import { describe, expect, it } from 'vitest'
import { parseProject, serializeProject } from '@/file/projectFile'
import { getBase, setBase } from '@/engine/animate'
import { vectorize } from '@/engine/vectorize'
import { createEmptyProject } from './factories'
import { artworkFromTrace, createVectorLayers, vectorColors, type VectorArtwork } from './vector'

const art: VectorArtwork = {
  width: 200,
  height: 100,
  elements: [
    { name: 'Gauche', paths: [{ d: 'M0 0H100V100H0Z', fill: '#ff0000', stroke: null, strokeWidth: 0, fillRule: 'nonzero' }] },
    { name: 'Droite', paths: [{ d: 'M150 25H190V75H150Z', fill: '#0000ff', stroke: '#000000', strokeWidth: 4, fillRule: 'nonzero' }] },
    { name: 'Vide', paths: [{ d: 'n’importe quoi', fill: '#00ff00', stroke: null, strokeWidth: 0, fillRule: 'nonzero' }] },
  ],
}

describe('dessin → calques', () => {
  it('crée un calque par élément, chacun à sa place dans la boîte', () => {
    const project = createEmptyProject()
    const layers = createVectorLayers(project, art, { box: { x: 100, y: 200, width: 400, height: 200 }, prefix: 'Logo' })
    expect(layers.map((l) => l.name)).toEqual(['Logo · Gauche', 'Logo · Droite'])
    const [left, right] = layers
    expect(left.transform).toMatchObject({ x: 200, y: 300, width: 200, height: 200 })
    expect(left.props.viewBox).toEqual({ x: 0, y: 0, width: 100, height: 100 })
    // La boîte inclut la moitié du contour.
    expect(right.props.viewBox).toEqual({ x: 148, y: 23, width: 44, height: 54 })
    expect(right.transform.x).toBe(100 + 170 * 2)
    expect(left.props.paths[0].length).toBe(400)
  })

  it('échelonne les entrées en cascade', () => {
    const layers = createVectorLayers(createEmptyProject(), art, { start: 1, cascade: 'pop' })
    expect(layers.map((l) => l.start)).toEqual([1, 1.12])
    expect(layers.every((l) => l.animIn?.preset === 'pop')).toBe(true)
  })

  it('anime la couleur via une teinte unique', () => {
    const [layer] = createVectorLayers(createEmptyProject(), art)
    expect(getBase(layer, 'color')).toBe('#ff0000')
    setBase(layer, 'color', '#123456')
    expect(layer.props.tint).toBe('#123456')
    expect(vectorColors(layer)).toEqual(['#ff0000'])
  })

  it('survit à l’enregistrement du projet', () => {
    const project = createEmptyProject()
    project.layers.push(...createVectorLayers(project, art))
    const { project: back } = parseProject(serializeProject(project))
    expect(back.layers).toEqual(project.layers)
  })

  it('transforme une image vectorisée en calques', () => {
    const data = new Uint8ClampedArray(20 * 20 * 4)
    for (let i = 0; i < 400; i++) data.set(i % 20 < 10 ? [255, 0, 0, 255] : [0, 0, 255, 255], i * 4)
    const traced = artworkFromTrace(vectorize({ width: 20, height: 20, data }, { colors: 2, removeBackground: false }))
    const layers = createVectorLayers(createEmptyProject(), traced)
    expect(layers).toHaveLength(2)
    expect(layers.map((l) => l.props.paths[0].fill).sort()).toEqual(['#0000ff', '#ff0000'])
  })
})
