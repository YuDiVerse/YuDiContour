/**
 * Re-export matrix utilities from coordinates3D for convenience
 */
export {
  type Matrix4x4,
  createIdentityMatrix4x4,
  createTranslationMatrix4x4,
  createRotationMatrix4x4,
  createScaleMatrix4x4,
  multiplyMatrix4x4,
  invertMatrix4x4,
  transform3D,
} from './coordinates3D'

