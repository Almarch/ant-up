import { TAU, softShadow } from './util.js';
import { drawAntSide, drawAntTop, drawDeadAnt, drawHoneypotHanging, drawSpores, drawZombie } from './ants.js';
import { broodHalf, drawAphid, drawAphidTop, drawCocoon, drawEgg, drawHoneydew, drawLarva, drawMealybug, drawPupa, drawSpider } from './critters.js';
import { drawDeadInsect, drawInsect } from './insects.js';
import { drawItem } from './seeds.js';

// What a crumb stolen from a granary looks like: bread, fungus or a bit of insect, one time out of three each.
const LOOT = ['bread', 'fungus', 'insect_piece', 'bread', 'fungus', 'wing', 'bread', 'fungus', 'shell', 'bread', 'fungus', 'leg'];

/** Any unit or item, by its category. `sun`: outside or in a plant, else underground. */
export function drawUnit(ctx, unit, category, t, sun) {
  switch (category) {
    case 'ant':
      if (unit.hanging) drawHoneypotHanging(ctx, unit, t);
      else if (unit.up) drawAntSide(ctx, unit, t, sun, unit.up);
      else drawAntTop(ctx, unit, t, sun);
      if (unit.infected) drawSpores(ctx, unit, t);
      break;
    case 'fungus': drawZombie(ctx, unit, t); break;
    case 'aphid':
      if (unit.type.endsWith('mealybug')) drawMealybug(ctx, unit, t);
      else if (unit.up) drawAphid(ctx, unit, t);
      else drawAphidTop(ctx, unit, t, sun);
      if (unit.ripeness) drawHoneydew(ctx, unit);
      break;
    case 'item':
      if (unit.left) {
        if (/worker|major|queen|honeypot|prince/.test(unit.type)) drawDeadAnt(ctx, unit, sun);
        else drawDeadInsect(ctx, unit, sun);
        break;
      }
      if (unit.ground) unit.angle += Math.sin(t * .012) * .05;   // turned over by the mandibles
      if (unit.chewed && unit.type !== 'leaf_piece') {
        // A seed shrinks in its own paste.
        softShadow(ctx, unit.sx + 1, unit.sy + 4, 25, 17, .6);
        drawItem(ctx, 'bread', unit.sx, unit.sy + 3, unit.phase, .5 + .5 * unit.chewed, false);
        drawItem(ctx, unit.type, unit.sx, unit.sy, unit.angle, 1 - .75 * unit.chewed, false);
        break;
      }
      if (unit.chewed) {
        if (unit.chewed > .45) drawItem(ctx, 'mash', unit.sx, unit.sy, unit.angle, .6 + .3 * unit.chewed, false);
        if (unit.chewed < .75) drawItem(ctx, 'leaf_piece', unit.sx, unit.sy, unit.angle + Math.sin(t * .012) * .08, 1 - unit.chewed, false);
        break;
      }
      if (unit.type === 'leaf_piece' && !unit.carrier) {
        // Lying flat, centred on its spot instead of held by its corner.
        ctx.save();
        ctx.translate(-Math.sin(unit.angle) * 21, Math.cos(unit.angle) * 21);
        drawItem(ctx, unit.type, unit.sx, unit.sy, unit.angle, 1, false);
        ctx.restore();
        break;
      }
      if (unit.type === 'crumb') {
        drawItem(ctx, LOOT[(Math.imul(unit.itemId ?? unit.phase, 0x9e3779b1) >>> 8) % LOOT.length], unit.sx, unit.sy, unit.angle, .3, false);
        break;
      }
      if (!sun && !unit.carrier && !unit.up) softShadow(ctx, unit.sx + 1, unit.sy + 4, ...(unit.type === 'soil' ? [15, 11] : [25, 17]), .6);
      drawItem(ctx, unit.type, unit.sx, unit.sy, unit.angle, 1, sun && !unit.carrier && !unit.up, unit.roll);
      break;
    case 'spider': drawSpider(ctx, unit, t); break;
    case 'insect': drawInsect(ctx, unit, sun); break;
    default:
      if (!unit.carrier && !unit.up) {
        const size = broodHalf(unit);
        if (sun) {
          ctx.fillStyle = 'rgba(30,26,10,.28)';
          ctx.beginPath();
          ctx.ellipse(unit.sx + 3, unit.sy + 5, size, size * .6, 0, 0, TAU);
          ctx.fill();
        } else {
          softShadow(ctx, unit.sx + 1, unit.sy + size * .35, size * 1.65, size * 1.2, .6);
        }
      }
      if (unit.type.endsWith('egg')) drawEgg(ctx, unit);
      else if (unit.type.endsWith('larva')) drawLarva(ctx, unit, t);
      else if (unit.type.endsWith('pupa')) drawPupa(ctx, unit);
      else drawCocoon(ctx, unit);
  }
}
