import { statusOf, type ComponentNode, type NodeId, type Position, type Source } from "./graph"

export type Shape = "box" | "drum" | "platform" | "orb" | "ring" | "crystal" | "cone"
export type Part = {
  node: NodeId
  shape: Shape
  glow: boolean
  color: string
  position: Position
  scale: Position
  rotation: Position
}

const steel = "#394e67"
const casing = "#233448"

export function modelParts(node: ComponentNode, source: Source): Part[] {
  const parts: Part[] = []
  const status = statusOf(node, source)
  const accent = status === "Unavailable" ? "#ff5969" : node.color

  function part(
    shape: Shape, color: string,
    x: number, y: number, z: number,
    width: number, height: number, depth: number,
    glow = false, rotation: Position = [0, 0, 0],
  ) {
    parts.push({
      node: node.id, shape, color, glow, rotation,
      position: [node.position[0] + x, y, node.position[2] + z],
      scale: [width, height, depth],
    })
  }

  function box(color: string, x: number, y: number, z: number, w: number, h: number, d: number, glow = false) {
    part("box", color, x, y, z, w, h, d, glow)
  }

  function monitor(x: number, z: number, scale: number) {
    box(steel, x, .72, z, .86 * scale, .56 * scale, .12)
    box(accent, x, .72, z + .068, .70 * scale, .41 * scale, .022, true)
    box(casing, x, .40, z, .10, .26, .12)
    box(steel, x, .28, z, .42, .06, .24)
  }

  function rack(x: number, units: number, width: number) {
    box(casing, x, .35 + units * .125, 0, width, units * .25 + .14, .75)
    for (let index = 0; index < units; index++) {
      const y = .40 + index * .25
      box(steel, x, y, .35, width * .88, .18, .12)
      box(accent, x - width * .21, y, .416, width * .29, .034, .022, true)
      box("#b7deed", x + width * .18, y, .42, .035, .035, .02, true)
      box("#b7deed", x + width * .28, y, .42, .035, .035, .02, true)
    }
  }

  part("platform", "#263d53", 0, .02, 0, 1.85, .19, 1.85)
  part("platform", accent, 0, .14, 0, 1.72, .035, 1.72, true)
  part("platform", "#1f3043", 0, .2, 0, 1.67, .09, 1.67)

  switch (node.id) {
    case "clients":
      monitor(-.37, .19, .88)
      monitor(.4, -.16, .75)
      box(steel, 0, .28, .43, .56, .05, .2)
      break
    case "nginx":
      for (const x of [-.38, .38]) {
        box(steel, x, .61, 0, .27, .75, .54)
        box(accent, x, .63, .28, .14, .49, .03, true)
      }
      box(accent, 0, 1.02, 0, 1.08, .18, .56, true)
      part("crystal", "#84f5cb", 0, .64, 0, .25, .35, .25, true)
      break
    case "gateway":
      rack(-.32, 5, .57)
      rack(.32, 4, .54)
      break
    case "api1":
      rack(0, 4, .84)
      box(accent, -.49, .79, 0, .07, .94, .65, true)
      break
    case "api2":
      rack(-.25, 3, .50)
      rack(.31, 3, .46)
      break
    case "redis":
      for (let index = 0; index < 4; index++) {
        const color = index % 2 ? accent : steel
        part("box", color, 0, .38 + index * .17, 0, .92, .12, .92, index === 3, [0, .55, 0])
      }
      break
    case "mongodb":
      part("drum", casing, 0, .75, 0, 1.02, 1.02, 1.02)
      for (let index = 0; index < 4; index++) {
        part("drum", index === 3 ? accent : steel, 0, .36 + index * .28, 0, 1.09, .08, 1.09, index === 3)
      }
      break
    case "catalog":
      for (let index = 0; index < 3; index++) {
        const y = .37 + index * .26
        box(steel, -.08, y, 0, .92, .19, .64)
        box(accent, .24, y, .33, .12, .12, .04, true)
      }
      box(accent, -.44, .66, 0, .10, .80, .69, true)
      break
    case "auth":
      part("ring", accent, 0, .91, 0, .68, .68, .68, true)
      box(steel, 0, .58, 0, .88, .64, .48)
      part("orb", accent, 0, .60, .26, .13, .13, .08, true)
      break
    case "users":
      for (const [x, z, scale] of [[-.33, .03, .75], [.28, -.12, .96]]) {
        const head = .39 * scale
        part("cone", steel, x, .51, z, .62 * scale, .59 * scale, .62 * scale)
        part("orb", accent, x, .89 * scale + .07, z, head, head, head, true)
      }
      break
    case "orders":
      for (const [x, y, z] of [[-.29, .47, .1], [.28, .47, .1], [0, .94, -.08]]) {
        box(steel, x, y, z, .49, .45, .51)
        box(accent, x, y + .23, z, .10, .03, .51, true)
      }
      break
    case "payments":
      box(steel, 0, .65, 0, 1.04, .70, .17)
      box(accent, 0, .81, .10, 1.04, .11, .03, true)
      box("#ffcb81", -.25, .57, .11, .21, .14, .04, true)
      break
    case "prometheus":
      part("drum", steel, 0, .35, 0, .76, .20, .76)
      part("cone", accent, 0, .87, 0, .56, .95, .56, true, [0, 0, -.18])
      part("cone", "#f6bb70", .22, .65, 0, .4, .65, .4, true, [0, 0, .4])
      break
    case "grafana":
      box(casing, 0, .68, 0, 1.16, .85, .20)
      for (let index = 0; index < 4; index++) {
        const height = .20 + (index % 3) * .16
        box(accent, -.37 + index * .25, .39 + height / 2, .13, .14, height, .05, true)
      }
      break
  }
  return parts
}
