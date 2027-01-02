// What the game computes again and again, for thousands of ants: where they are, in which room or gallery, who is close to whom, what they see.
// The rules stay in Python, and so do all the objects: nothing is remembered here from one step to the next. Built by `build.py`.
#include <Python.h>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <new>
#include <unordered_map>
#include <vector>

using std::vector;

struct Point { double x, y; };
struct Failure {};   // a Python exception is set

// As precise as `math.dist`, for the same world with or without this file.
static double norm(double dx, double dy) { return (double)std::sqrt((long double)dx * dx + (long double)dy * dy); }
static double dist(Point a, Point b) { return norm(a.x - b.x, a.y - b.y); }
static int64_t cell_of(double v, double cell) { return (int64_t)std::floor(v / cell); }

// Closest point to p on segment ab.
static Point project(Point p, Point a, Point b) {
    double dx = b.x - a.x, dy = b.y - a.y, square = dx * dx + dy * dy;
    double k = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (square ? square : 1);
    k = k < 0 ? 0 : k > 1 ? 1 : k;
    return {a.x + dx * k, a.y + dy * k};
}

struct Cell {
    int64_t column, row, size;
    bool operator==(const Cell& o) const { return column == o.column && row == o.row && size == o.size; }
};
struct CellHash {
    size_t operator()(const Cell& c) const { return (size_t)((c.column * 73856093) ^ (c.row * 19349663) ^ (c.size * 83492791)); }
};
template <class T> using Cells = std::unordered_map<Cell, T, CellHash>;

// ---------------------------------------------------------------- from and to Python

struct Ref {   // owns a reference
    PyObject* o;
    explicit Ref(PyObject* o) : o(o) { if (!o) throw Failure(); }
    Ref(Ref&& r) : o(r.o) { r.o = nullptr; }
    Ref(const Ref&) = delete;
    ~Ref() { Py_XDECREF(o); }
    PyObject* give() { PyObject* r = o; o = nullptr; return r; }
};

static double number(PyObject* o) {
    double v = PyFloat_AsDouble(o);
    if (v == -1 && PyErr_Occurred()) throw Failure();
    return v;
}
static long long integer(PyObject* o) {
    long long v = PyLong_AsLongLong(o);
    if (v == -1 && PyErr_Occurred()) throw Failure();
    return v;
}
static bool truth(PyObject* o) {
    int v = PyObject_IsTrue(o);
    if (v < 0) throw Failure();
    return v;
}

struct Items {   // those of a list or a tuple
    Ref all;
    Py_ssize_t size;
    explicit Items(PyObject* o, Py_ssize_t expected = -1) : all(PySequence_Fast(o, "a list is expected")), size(PySequence_Fast_GET_SIZE(all.o)) {
        if (expected >= 0 && size != expected) { PyErr_SetString(PyExc_ValueError, "wrong number of values"); throw Failure(); }
    }
    PyObject* operator[](Py_ssize_t i) const { return PySequence_Fast_GET_ITEM(all.o, i); }
};

static Point point(PyObject* o) { Items p(o, 2); return {number(p[0]), number(p[1])}; }
static vector<Point> points(PyObject* o) {
    Items all(o);
    vector<Point> found;
    found.reserve(all.size);
    for (Py_ssize_t i = 0; i < all.size; i++) found.push_back(point(all[i]));
    return found;
}
static PyObject* pair(Point p) {
    Ref x(PyFloat_FromDouble(p.x)), y(PyFloat_FromDouble(p.y));
    return PyTuple_Pack(2, x.o, y.o);
}
static void add(Ref& list, PyObject* item) { Ref one(item); if (PyList_Append(list.o, one.o)) throw Failure(); }

// A C++ object held by a Python one. What is thrown inside becomes the exception that Python sees.
template <class T> struct Bound { PyObject_HEAD T* it; };
template <class T> static T& of(PyObject* self) { return *((Bound<T>*)self)->it; }
template <class T> static PyObject* make(PyTypeObject* type, PyObject* args, PyObject*) {
    PyObject* self = type->tp_alloc(type, 0);
    if (!self) return nullptr;
    try { ((Bound<T>*)self)->it = new T(args); return self; }
    catch (Failure&) {}
    catch (std::bad_alloc&) { PyErr_NoMemory(); }
    Py_DECREF(self);
    return nullptr;
}
template <class T> static void unmake(PyObject* self) {
    PyTypeObject* type = Py_TYPE(self);
    delete ((Bound<T>*)self)->it;
    type->tp_free(self);
    Py_DECREF(type);
}
template <PyObject* (*F)(PyObject*, PyObject* const*)> static PyObject* guarded(PyObject* self, PyObject* const* args, Py_ssize_t) {
    try { return F(self, args); }
    catch (Failure&) { return nullptr; }
    catch (std::bad_alloc&) { return PyErr_NoMemory(); }
}
template <PyObject* (*F)(PyObject*, PyObject* const*), Py_ssize_t N> static PyObject* call(PyObject* self, PyObject* const* args, Py_ssize_t n) {
    if (n != N) { PyErr_Format(PyExc_TypeError, "%zd arguments expected, not %zd", N, n); return nullptr; }
    return guarded<F>(self, args, n);
}
#define METHOD(name, f, n, doc) {name, (PyCFunction)(void (*)(void))call<f, n>, METH_FASTCALL, doc}

// ---------------------------------------------------------------- the ground

// Things with a box. `near` gives those that may be the closest to a point.
struct Boxes {
    struct Box { double left, top, right, bottom; };
    vector<Box> boxes;
    vector<Ref> things;
    double cell;
    Cells<vector<int>> cells;
    std::unordered_map<const vector<int>*, Ref> lists;

    explicit Boxes(PyObject* args) {
        Items given(args, 2), all(given[0]);
        cell = number(given[1]);
        for (Py_ssize_t i = 0; i < all.size; i++) {
            Items one(all[i], 2), box(one[0], 4);
            boxes.push_back({number(box[0]), number(box[1]), number(box[2]), number(box[3])});
            things.emplace_back(Py_NewRef(one[1]));
        }
    }

    const vector<int>& close(int64_t column, int64_t row, int64_t size) {   // `size`: in cells
        auto known = cells.find({column, row, size});
        if (known != cells.end()) return known->second;
        vector<int> all;
        if (size < 16) all = close(cell_of(column, 4), cell_of(row, 4), 4 * size);   // one of those of a cell four times larger
        else for (size_t i = 0; i < boxes.size(); i++) all.push_back((int)i);
        double side = size * cell, x0 = column * side, y0 = row * side, x1 = x0 + side, y1 = y0 + side, least = INFINITY;
        vector<double> gaps;
        for (int i : all) {
            const Box& b = boxes[i];
            double dx = std::max(x1 - b.left, b.right - x0), dy = std::max(y1 - b.top, b.bottom - y0);
            least = std::min(least, dx * dx + dy * dy);
            dx = std::max({0., b.left - x1, x0 - b.right}), dy = std::max({0., b.top - y1, y0 - b.bottom});
            gaps.push_back(dx * dx + dy * dy);
        }
        double reach = (std::sqrt(least) + 1) * (std::sqrt(least) + 1);
        vector<int> found;
        for (size_t i = 0; i < all.size(); i++) if (gaps[i] <= reach) found.push_back(all[i]);
        return cells[{column, row, size}] = std::move(found);
    }
};

static PyObject* boxes_near(PyObject* self, PyObject* const* args) {
    Boxes& b = of<Boxes>(self);
    const vector<int>& close = b.close(cell_of(number(args[0]), b.cell), cell_of(number(args[1]), b.cell), 1);
    auto known = b.lists.find(&close);   // the cells never move in memory
    if (known == b.lists.end()) {
        Ref list(PyList_New(0));
        for (int i : close) add(list, Py_NewRef(b.things[i].o));
        known = b.lists.emplace(&close, std::move(list)).first;
    }
    return Py_NewRef(known->second.o);
}

// Rooms and galleries of a floor.
struct Floor {
    struct Room { double x, y, rx, ry; };
    struct Tunnel { bool tiny; vector<Point> line; };
    vector<Room> rooms;
    vector<Tunnel> tunnels;
    vector<Ref> room_things, tunnel_things;
    double cell;
    Cells<vector<int>> rooms_near, tunnels_near[2];

    explicit Floor(PyObject* args) {
        Items given(args, 3), r(given[0]), t(given[1]);
        cell = number(given[2]);
        for (Py_ssize_t i = 0; i < r.size; i++) {
            Items one(r[i], 5);
            rooms.push_back({number(one[1]), number(one[2]), number(one[3]), number(one[4])});
            room_things.emplace_back(Py_NewRef(one[0]));
        }
        for (Py_ssize_t i = 0; i < t.size; i++) {
            Items one(t[i], 3);
            tunnels.push_back({truth(one[1]), points(one[2])});
            tunnel_things.emplace_back(Py_NewRef(one[0]));
        }
    }

    const vector<int>& rooms_of(int64_t column, int64_t row, int64_t size) {
        auto known = rooms_near.find({column, row, size});
        if (known != rooms_near.end()) return known->second;
        vector<int> all, found;
        if (size == 1) all = rooms_of(cell_of(column, 16), cell_of(row, 16), 16);
        else for (size_t i = 0; i < rooms.size(); i++) all.push_back((int)i);
        double side = size * cell, left = column * side, top = row * side;
        for (int i : all) {
            const Room& r = rooms[i];
            if (r.x - r.rx <= left + side && r.x + r.rx >= left && r.y - r.ry <= top + side && r.y + r.ry >= top) found.push_back(i);
        }
        return rooms_near[{column, row, size}] = std::move(found);
    }

    static double gap(Point p, const vector<Point>& line) {
        double least = INFINITY;
        for (Point q : line) least = std::min(least, dist(p, q));
        return least;
    }

    // Galleries that are the closest somewhere in a cell.
    const vector<int>& tunnels_of(bool slight, int64_t column, int64_t row, int64_t size) {
        auto& cells = tunnels_near[slight];
        auto known = cells.find({column, row, size});
        if (known != cells.end()) return known->second;
        vector<int> all, found;
        if (size == 1) all = tunnels_of(slight, cell_of(column, 16), cell_of(row, 16), 16);
        else for (size_t i = 0; i < tunnels.size(); i++) if (slight || !tunnels[i].tiny) all.push_back((int)i);
        double side = size * cell, least = INFINITY;
        Point middle = {(column + .5) * side, (row + .5) * side};
        vector<double> gaps;
        for (int i : all) { gaps.push_back(gap(middle, tunnels[i].line)); least = std::min(least, gaps.back()); }
        for (size_t i = 0; i < all.size(); i++) if (gaps[i] <= least + side * 1.5) found.push_back(all[i]);
        return cells[{column, row, size}] = std::move(found);
    }

    int room_at(Point p) {
        for (int i : rooms_of(cell_of(p.x, cell), cell_of(p.y, cell), 1))
            if (norm((p.x - rooms[i].x) / rooms[i].rx, (p.y - rooms[i].y) / rooms[i].ry) < 1) return i;
        return -1;
    }

    int tunnel_at(Point p, bool slight) {
        const vector<int>& near = tunnels_of(slight, cell_of(p.x, cell), cell_of(p.y, cell), 1);
        if (near.size() < 2) return near.empty() ? -1 : near[0];
        int best = -1;
        double least = INFINITY;
        for (int i : near) {
            double d = gap(p, tunnels[i].line);
            if (d < least) { least = d; best = i; }
        }
        return best;
    }
};

static PyObject* floor_room(PyObject* self, PyObject* const* args) {
    Floor& f = of<Floor>(self);
    int i = f.room_at(point(args[0]));
    return Py_NewRef(i < 0 ? Py_None : f.room_things[i].o);
}
static PyObject* floor_tunnel(PyObject* self, PyObject* const* args) {
    Floor& f = of<Floor>(self);
    int i = f.tunnel_at(point(args[0]), truth(args[1]));
    return Py_NewRef(i < 0 ? Py_None : f.tunnel_things[i].o);
}

// Round places: openings, pits, things that lie on the ground.
struct Discs {
    struct Disc { Point centre; double radius; };
    vector<Disc> discs;
    explicit Discs(PyObject* args) {
        Items given(args, 1), all(given[0]);
        for (Py_ssize_t i = 0; i < all.size; i++) { Items one(all[i], 2); discs.push_back({point(one[0]), number(one[1])}); }
    }
};
static PyObject* discs_within(PyObject* self, PyObject* const* args) {
    Point p = point(args[0]);
    double reach = number(args[1]);
    const auto& discs = of<Discs>(self).discs;
    Ref found(PyList_New(0));
    for (size_t i = 0; i < discs.size(); i++) {
        double d = dist(p, discs[i].centre);
        if (d < reach) add(found, Py_BuildValue("(dn)", d, (Py_ssize_t)i));
    }
    return found.give();
}
static PyObject* discs_hold(PyObject* self, PyObject* const* args) {
    Point p = point(args[0]);
    for (const auto& disc : of<Discs>(self).discs) if (dist(p, disc.centre) < disc.radius) Py_RETURN_TRUE;
    Py_RETURN_FALSE;
}
static PyObject* discs_entered(PyObject* self, PyObject* const* args) {
    Point a = point(args[0]), b = point(args[1]);
    for (const auto& disc : of<Discs>(self).discs)
        if (dist(disc.centre, project(disc.centre, a, b)) < disc.radius && disc.radius < dist(disc.centre, a)) Py_RETURN_TRUE;
    Py_RETURN_FALSE;
}
static PyObject* discs_beside(PyObject* self, PyObject* const* args) {
    double left = INFINITY, top = INFINITY, right = -INFINITY, bottom = -INFINITY;
    for (Point p : points(args[0])) left = std::min(left, p.x), right = std::max(right, p.x), top = std::min(top, p.y), bottom = std::max(bottom, p.y);
    for (const auto& [centre, radius] : of<Discs>(self).discs)
        if (left - radius < centre.x && centre.x < right + radius && top - radius < centre.y && centre.y < bottom + radius) Py_RETURN_TRUE;
    Py_RETURN_FALSE;
}

// ---------------------------------------------------------------- units

static PyObject *s_x, *s_y, *s_path, *s_arrives_at, *s_departed_at, *s_path_speed;

static PyObject* where(PyObject* unit, double now) {
    Ref arrives(PyObject_GetAttr(unit, s_arrives_at));
    if (arrives.o == Py_None) {
        Ref x(PyObject_GetAttr(unit, s_x)), y(PyObject_GetAttr(unit, s_y));
        return PyTuple_Pack(2, x.o, y.o);
    }
    Ref departed(PyObject_GetAttr(unit, s_departed_at)), speed(PyObject_GetAttr(unit, s_path_speed)), given(PyObject_GetAttr(unit, s_path));
    Items path(given.o);
    double left = std::max(0., now - number(departed.o)) * number(speed.o);
    if (!path.size) { PyErr_SetString(PyExc_IndexError, "an empty path"); throw Failure(); }
    Point a = point(path[0]);
    for (Py_ssize_t i = 1; i < path.size; i++) {
        Point b = point(path[i]);
        double step = dist(a, b);
        if (left < step) {
            double k = left / step;
            return pair({a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k});
        }
        left -= step;
        a = b;
    }
    return PySequence_Tuple(path[path.size - 1]);
}
static PyObject* position(PyObject*, PyObject* const* args) { return where(args[0], number(args[1])); }

// Where a unit will be, and in which gallery, at some moments to come.
static PyObject* floor_follow(PyObject* self, PyObject* const* args) {
    Floor& f = of<Floor>(self);
    bool slight = truth(args[1]);
    Items moments(args[2]);
    Ref spots(PyList_New(0)), tunnels(PyList_New(0));
    for (Py_ssize_t i = 0; i < moments.size; i++) {
        PyObject* spot = where(args[0], number(moments[i]));
        add(spots, spot);
        Point p = point(spot);
        int tunnel = f.room_at(p) < 0 ? f.tunnel_at(p, slight) : -1;
        add(tunnels, Py_NewRef(tunnel < 0 ? Py_None : f.tunnel_things[tunnel].o));
    }
    return PyTuple_Pack(2, spots.o, tunnels.o);
}

// (i, [j, k…]) for each point that has others within reach, those that come later in the list only. Two that stand still do not count.
static PyObject* close_by(PyObject*, PyObject* const* args) {
    vector<Point> spots = points(args[0]);
    Items moving(args[1], (Py_ssize_t)spots.size());
    double reach = number(args[2]);
    vector<char> moves;
    Cells<vector<int>> cells;
    for (size_t i = 0; i < spots.size(); i++) {
        moves.push_back(truth(moving[i]));
        cells[{cell_of(spots[i].x, reach), cell_of(spots[i].y, reach), 1}].push_back((int)i);
    }
    Ref found(PyList_New(0));
    vector<int> around;
    for (size_t i = 0; i < spots.size(); i++) {
        around.clear();
        int64_t column = cell_of(spots[i].x, reach), row = cell_of(spots[i].y, reach);
        for (int64_t c = column - 1; c <= column + 1; c++) for (int64_t r = row - 1; r <= row + 1; r++) {
            auto cell = cells.find({c, r, 1});
            if (cell == cells.end()) continue;
            for (auto j = std::upper_bound(cell->second.begin(), cell->second.end(), (int)i); j != cell->second.end(); ++j)
                if ((moves[i] || moves[*j]) && dist(spots[i], spots[*j]) <= reach) around.push_back(*j);
        }
        if (around.empty()) continue;
        std::sort(around.begin(), around.end());
        Ref others(PyList_New(0));
        for (int j : around) add(others, PyLong_FromLong(j));
        add(found, Py_BuildValue("(nO)", (Py_ssize_t)i, others.o));
    }
    return found.give();
}

// ---------------------------------------------------------------- galleries

// The line of a gallery.
struct Line {
    vector<Point> line;
    explicit Line(PyObject* args) { Items given(args, 1); line = points(given[0]); }

    double along(Point p) const {
        double passed = 0, off = INFINITY, s = 0;
        for (size_t i = 0; i + 1 < line.size(); i++) {
            Point a = line[i], b = line[i + 1], near = project(p, a, b);
            double d = dist(p, near), at = passed + dist(a, near);
            if (d < off || (d == off && at < s)) { off = d; s = at; }
            passed += dist(a, b);
        }
        return s == 0 ? -off : s == passed ? passed + off : s;
    }
};
static PyObject* line_along(PyObject* self, PyObject* const* args) { return PyFloat_FromDouble(of<Line>(self).along(point(args[0]))); }

// Those in a gallery, majors first. `next` looks for two that come too close.
struct Queue {
    struct Walker { double here, there; long long pk; bool major, fights; double size, reach; };
    vector<Walker> walkers;
    vector<double> places;   // of the majors, in order
    double contact;

    static Walker walker(PyObject* o) {
        Items w(o, 7);
        return {number(w[0]), number(w[1]), integer(w[2]), truth(w[3]), truth(w[4]), number(w[5]), number(w[6])};
    }
    explicit Queue(PyObject* args) {
        Items given(args, 2), all(given[0]);
        contact = number(given[1]);
        for (Py_ssize_t i = 0; i < all.size; i++) walkers.push_back(walker(all[i]));
        line_up();
    }
    void line_up() {
        places.clear();
        for (const Walker& w : walkers) if (w.major) places.push_back(w.here);
        std::sort(places.begin(), places.end());
    }
    bool too_close(const Walker& major, const Walker& other) const {
        double low = std::min(major.here, other.here), high = std::max(major.here, other.here);
        if (std::upper_bound(places.begin(), places.end(), low) < std::lower_bound(places.begin(), places.end(), high)) return false;   // there is one in between
        double side = other.here > major.here ? 1 : -1, reach = contact * (major.size + other.size);
        if (other.fights) reach = std::min(reach, contact * (other.reach + major.size));   // whoever attacks has to come within reach, however long its own body is
        double gap = (other.here - major.here) * side, soon = (other.there - major.there) * side;
        bool face_to_face = (other.there - other.here) * side < -1 && (major.there - major.here) * side > 1 && other.major;   // they settle it from afar
        return soon < std::min(reach, gap - .5) || face_to_face;
    }
};
static PyObject* queue_next(PyObject* self, PyObject* const* args) {
    const Queue& q = of<Queue>(self);
    size_t n = q.walkers.size();
    for (size_t k = (size_t)integer(args[0]); k < n * n; k++) {
        const Queue::Walker &major = q.walkers[k / n], &other = q.walkers[k % n];
        if (!major.major) break;
        if (k / n != k % n && !(other.major && other.pk < major.pk) && q.too_close(major, other)) return PyLong_FromSize_t(k);
    }
    return PyLong_FromLong(-1);
}
static PyObject* queue_update(PyObject* self, PyObject* const* args) {
    Queue& q = of<Queue>(self);
    size_t i = (size_t)integer(args[0]);
    if (i >= q.walkers.size()) { PyErr_SetString(PyExc_IndexError, "nobody there"); throw Failure(); }
    q.walkers[i] = Queue::walker(args[1]);
    q.line_up();
    Py_RETURN_NONE;
}

// ---------------------------------------------------------------- sight

// What eyes see, as far as `sight`.
struct Eyes {
    double sight, square;
    Cells<vector<Point>> squares;   // small enough for an eye to see the whole of its own
    explicit Eyes(PyObject* args) {
        Items given(args, 2);
        sight = number(given[1]);
        square = .7 * sight;
        for (Point p : points(given[0])) squares[{cell_of(p.x, square), cell_of(p.y, square), 1}].push_back(p);
    }
    bool see(Point p) const {
        int64_t column = cell_of(p.x, square), row = cell_of(p.y, square);
        if (squares.count({column, row, 1})) return true;
        for (int64_t c = column - 2; c <= column + 2; c++) for (int64_t r = row - 2; r <= row + 2; r++) {
            auto found = squares.find({c, r, 1});
            if (found != squares.end()) for (Point eye : found->second) if (dist(p, eye) < sight) return true;
        }
        return false;
    }
};
static PyObject* eyes_see(PyObject* self, PyObject* const* args) { return PyBool_FromLong(of<Eyes>(self).see(point(args[0]))); }

// The explored cells of a garden, one bit for each, with those in sight of these eyes.
static PyObject* explore(PyObject*, PyObject* const* args) {
    char* known;
    Py_ssize_t size;
    if (PyBytes_AsStringAndSize(args[0], &known, &size)) throw Failure();
    int64_t columns = integer(args[1]), rows = integer(args[2]);
    vector<Point> eyes = points(args[3]);
    double sight = number(args[4]), cell = number(args[5]);
    Ref cells(PyBytes_FromStringAndSize(nullptr, (columns * rows + 7) / 8));
    auto* bits = (unsigned char*)PyBytes_AS_STRING(cells.o);
    std::fill(bits, bits + PyBytes_GET_SIZE(cells.o), 0);
    std::copy(known, known + std::min(size, PyBytes_GET_SIZE(cells.o)), bits);
    for (Point p : eyes) {
        int64_t last_row = std::min(rows, (int64_t)((p.y + sight) / cell) + 1);
        for (int64_t row = std::max((int64_t)0, (int64_t)((p.y - sight) / cell)); row < last_row; row++) {
            double off = (row + .5) * cell - p.y, half = sight * sight - off * off;
            if (half < 0) continue;
            half = std::sqrt(half);
            int64_t first = std::max((int64_t)0, (int64_t)std::nearbyint((p.x - half) / cell)) + row * columns;
            int64_t last = std::min(columns, (int64_t)std::nearbyint((p.x + half) / cell)) + row * columns;
            while (first < last) {
                if (first % 8 == 0 && last - first >= 8) { bits[first / 8] = 255; first += 8; }
                else { bits[first / 8] |= 1 << first % 8; first++; }
            }
        }
    }
    return cells.give();
}

// ---------------------------------------------------------------- the module

static PyMethodDef boxes_methods[] = {METHOD("near", boxes_near, 2, "near(x, y): things that may be the closest to a point."), {}};
static PyMethodDef floor_methods[] = {
    METHOD("room", floor_room, 1, "room(p): the one that holds a point, or None."),
    METHOD("follow", floor_follow, 3, "follow(unit, slight, moments): where it will be, and the gallery or None."),
    METHOD("tunnel", floor_tunnel, 2, "tunnel(p, slight): the closest gallery. Those of thief ants are for who is slight."), {}};
static PyMethodDef discs_methods[] = {
    METHOD("within", discs_within, 2, "within(p, reach): (distance, i) for each centre closer than that."),
    METHOD("hold", discs_hold, 1, "hold(p): whether a point is inside one of them."),
    METHOD("entered", discs_entered, 2, "entered(a, b): whether one comes into one of them, from outside."),
    METHOD("beside", discs_beside, 1, "beside(path): whether the box around a path reaches one of them."), {}};
static PyMethodDef line_methods[] = {METHOD("along", line_along, 1, "along(p): distance from the first end. Beyond its ends, it goes on."), {}};
static PyMethodDef queue_methods[] = {
    METHOD("next", queue_next, 1, "next(k): from k on, the first major * how many + other that come too close, or -1."),
    METHOD("update", queue_update, 2, "update(i, walker)"), {}};
static PyMethodDef eyes_methods[] = {METHOD("see", eyes_see, 1, "see(p): whether a point is in sight."), {}};
static PyMethodDef functions[] = {
    METHOD("position", position, 2, "position(unit, now): where a unit is on its path."),
    METHOD("close_by", close_by, 3, "close_by(spots, moving, reach): (i, [j, k...]) for those that are close to others."),
    METHOD("explore", explore, 6, "explore(cells, columns, rows, eyes, sight, cell): the explored cells, with those in sight."), {}};

template <class T> static int add_type(PyObject* module, const char* name, PyMethodDef* methods) {
    PyType_Slot slots[] = {{Py_tp_new, (void*)make<T>}, {Py_tp_dealloc, (void*)unmake<T>}, {Py_tp_methods, methods}, {0, nullptr}};
    PyType_Spec spec = {name, sizeof(Bound<T>), 0, Py_TPFLAGS_DEFAULT, slots};
    PyObject* type = PyType_FromSpec(&spec);
    return type ? PyModule_AddObject(module, name + sizeof("game._engine"), type) : -1;
}

static PyModuleDef definition = {PyModuleDef_HEAD_INIT, "_engine", "The heavy computing of the game. See engine.cpp.", -1, functions, nullptr, nullptr, nullptr, nullptr};

PyMODINIT_FUNC PyInit__engine() {
    s_x = PyUnicode_InternFromString("x"), s_y = PyUnicode_InternFromString("y"), s_path = PyUnicode_InternFromString("path");
    s_arrives_at = PyUnicode_InternFromString("arrives_at"), s_departed_at = PyUnicode_InternFromString("departed_at"), s_path_speed = PyUnicode_InternFromString("path_speed");
    PyObject* module = PyModule_Create(&definition);
    if (!module || add_type<Boxes>(module, "game._engine.Boxes", boxes_methods) || add_type<Floor>(module, "game._engine.Floor", floor_methods)
        || add_type<Discs>(module, "game._engine.Discs", discs_methods) || add_type<Line>(module, "game._engine.Line", line_methods) || add_type<Queue>(module, "game._engine.Queue", queue_methods)
        || add_type<Eyes>(module, "game._engine.Eyes", eyes_methods)) return nullptr;
    return module;
}
