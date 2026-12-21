import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cropPixels, cropFileName, editCrop, validateCropSize } from '../src/shared/image-crop.js'

test('crop coordinates use original pixels and keep fractional/edge gestures inside the image', () => {
  const image = { width: 160, height: 80 }
  assert.deepEqual(cropPixels({ x: 50, y: 50, width: 50, height: 50 }, image), { x: 80, y: 40, width: 80, height: 40 })
  assert.deepEqual(cropPixels({ x: 99.99, y: 99.99, width: 20, height: 20 }, image), { x: 159, y: 79, width: 1, height: 1 })
  assert.throws(() => cropPixels({ x: 0, y: 0, width: 0, height: 10 }, image), /Select an area/)
  assert.throws(() => cropPixels({ x: NaN, y: 0, width: 10, height: 10 }, image), /Select an area/)
  assert.throws(() => cropPixels({ x: 0, y: 0, width: 10, height: 10 }, { width: 0, height: 0 }), /Select an area/)
})

test('precise edits retain the crop ratio, fit its bounds and permit moving the selected rectangle', () => {
  const image = { width: 160, height: 80 }, full = { x: 0, y: 0, width: 100, height: 100 }
  let crop = editCrop(full, image, 'width', 40, 1)
  crop = editCrop(crop, image, 'x', 120, 1); crop = editCrop(crop, image, 'y', 40, 1)
  assert.deepEqual(cropPixels(crop, image), { x: 120, y: 40, width: 40, height: 40 })
  crop = editCrop(crop, image, 'height', 1000, 1)
  assert.deepEqual(cropPixels(crop, image), { x: 80, y: 0, width: 80, height: 80 })
  assert.deepEqual(editCrop(crop, image, 'width', NaN), crop)
})

test('crop encoding bounds memory and produces an ordinary safe PNG filename', () => {
  validateCropSize({ width: 8000, height: 4000 })
  assert.throws(() => validateCropSize({ width: 8193, height: 1 }), /8192/)
  assert.throws(() => validateCropSize({ width: 6000, height: 6000 }), /32 megapixels/)
  assert.equal(cropFileName('folder/截图 one.jpeg'), '截图 one-crop.png')
  assert.equal(cropFileName('image-crop.png'), 'image-crop.png')
  assert.equal(cropFileName(''), 'image-crop.png')
})
