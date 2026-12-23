import type { NewSceneObject } from '../core/board/schema'

export type NewObjectOf<T extends NewSceneObject['type']> = Extract<NewSceneObject, { type: T }>

/** Takes each object that a run draws. */
export type Emit = (object: NewSceneObject) => void

/** Checks the arguments of a Python call and draws the object that they describe. */
export type FunctionImplementation = (args: unknown[], emit: Emit) => void

/**
 * Function registry - maps function names to their implementations
 */
const functionRegistry = new Map<string, FunctionImplementation>()

/**
 * Register a new predefined function
 * @param name Function name (e.g., 'draw', 'plot')
 * @param implementation Function implementation
 */
export function registerFunction(name: string, implementation: FunctionImplementation): void {
  if (functionRegistry.has(name)) {
    console.warn(`[pythonFunctions] Function '${name}' is already registered. Overwriting.`)
  }
  functionRegistry.set(name, implementation)
}

/**
 * Get all registered function names
 */
export function getRegisteredFunctionNames(): string[] {
  return Array.from(functionRegistry.keys())
}

/**
 * Get a registered function implementation
 */
export function getFunctionImplementation(name: string): FunctionImplementation | undefined {
  return functionRegistry.get(name)
}

/**
 * Check if a function is registered
 */
export function isFunctionRegistered(name: string): boolean {
  return functionRegistry.has(name)
}

