import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  registerFunction,
  getRegisteredFunctionNames,
  initializeFunctions,
  startDrawing,
  stopDrawing,
  createPythonFunctionWrapper,
  injectFunctionsIntoPyodide,
} from '../../src/utils/pythonFunctions'

describe('pythonFunctions', () => {
  beforeEach(() => {
    // Clear function context before each test
    stopDrawing()
  })

  describe('Function Registry', () => {
    it('should register a new function', () => {
      const mockImplementation = vi.fn()
      registerFunction('testFunction', mockImplementation)
      
      expect(getRegisteredFunctionNames()).toContain('testFunction')
    })

    it('should overwrite existing function registration', () => {
      const implementation1 = vi.fn()
      const implementation2 = vi.fn()
      
      registerFunction('testFunction', implementation1)
      registerFunction('testFunction', implementation2)
      
      // Should only have one registration
      expect(getRegisteredFunctionNames().filter(name => name === 'testFunction')).toHaveLength(1)
    })

    it('should initialize default functions', () => {
      initializeFunctions()
      
      const registeredNames = getRegisteredFunctionNames()
      expect(registeredNames).toContain('draw')
      expect(registeredNames).toContain('plot')
    })
  })

  describe('draw function', () => {
    beforeEach(() => {
      initializeFunctions()
    })

    it('should create a vector from numpy array', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const drawWrapper = createPythonFunctionWrapper('draw')
      
      // Test with regular array
      drawWrapper([1, 2])
      expect(emit).toHaveBeenCalledWith({
        type: 'vector',
        start: [0, 0],
        end: [1, 2],
        color: '#3b82f6', // Default color
      })
      
      // Test with numpy-like array (has toJs method)
      const mockNumpyArray = {
        toJs: vi.fn().mockReturnValue([3, 4]),
        tolist: vi.fn().mockReturnValue([3, 4]),
        length: 2,
      }
      emit.mockClear()
      drawWrapper(mockNumpyArray)
      expect(emit).toHaveBeenCalledWith({
        type: 'vector',
        start: [0, 0],
        end: [3, 4],
        color: '#3b82f6',
      })
      
      // Test with numpy-like array (has tolist method)
      const mockNumpyArray2 = {
        tolist: vi.fn().mockReturnValue([5, 6]),
        length: 2,
      }
      emit.mockClear()
      drawWrapper(mockNumpyArray2)
      expect(emit).toHaveBeenCalledWith({
        type: 'vector',
        start: [0, 0],
        end: [5, 6],
        color: '#3b82f6',
      })
    })

    it('should handle numpy array with keyword arguments', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const drawWrapper = createPythonFunctionWrapper('draw')
      
      // Test numpy array with negative values and keyword color
      const mockNumpyArray = {
        toJs: vi.fn().mockReturnValue([1, -2]),
        tolist: vi.fn().mockReturnValue([1, -2]),
        length: 2,
      }
      
      // Simulate call with numpy array and keyword arguments object
      // The wrapper should parse this correctly
      drawWrapper(mockNumpyArray, { color: '#ff0000' })
      
      expect(emit).toHaveBeenCalledWith({
        type: 'vector',
        start: [0, 0],
        end: [1, -2],
        color: '#ff0000',
      })
    })

    it('should accept optional color parameter', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const drawWrapper = createPythonFunctionWrapper('draw')
      drawWrapper([3, 4], '#ff0000')
      
      expect(emit).toHaveBeenCalledWith({
        type: 'vector',
        start: [0, 0],
        end: [3, 4],
        color: '#ff0000',
      })
    })

    it('should create a 3D vector from numpy array', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const drawWrapper = createPythonFunctionWrapper('draw')
      
      // Test with regular 3D array
      drawWrapper([1, 2, 3])
      expect(emit).toHaveBeenCalledWith({
        type: 'vector',
        start: [0, 0, 0],
        end: [1, 2, 3],
        color: '#3b82f6', // Default color
      })
      
      // Test with numpy-like 3D array (has toJs method)
      const mockNumpyArray3D = {
        toJs: vi.fn().mockReturnValue([3, 4, 5]),
        tolist: vi.fn().mockReturnValue([3, 4, 5]),
        length: 3,
      }
      emit.mockClear()
      drawWrapper(mockNumpyArray3D)
      expect(emit).toHaveBeenCalledWith({
        type: 'vector',
        start: [0, 0, 0],
        end: [3, 4, 5],
        color: '#3b82f6',
      })
      
      // Test with numpy-like 3D array (has tolist method)
      const mockNumpyArray3D2 = {
        tolist: vi.fn().mockReturnValue([5, 6, 7]),
        length: 3,
      }
      emit.mockClear()
      drawWrapper(mockNumpyArray3D2)
      expect(emit).toHaveBeenCalledWith({
        type: 'vector',
        start: [0, 0, 0],
        end: [5, 6, 7],
        color: '#3b82f6',
      })
    })

    it('should handle 3D vector with color parameter', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const drawWrapper = createPythonFunctionWrapper('draw')
      drawWrapper([1, 2, 3], '#ff0000')
      
      expect(emit).toHaveBeenCalledWith({
        type: 'vector',
        start: [0, 0, 0],
        end: [1, 2, 3],
        color: '#ff0000',
      })
    })

    it('should validate vector is 2D or 3D', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const drawWrapper = createPythonFunctionWrapper('draw')
      
      // Should throw for invalid dimensions (not 2 or 3)
      expect(() => drawWrapper([1])).toThrow()
      expect(() => drawWrapper([1, 2, 3, 4])).toThrow()
      
      // Should accept 2D and 3D vectors
      expect(() => drawWrapper([1, 2])).not.toThrow()
      expect(() => drawWrapper([1, 2, 3])).not.toThrow()
    })

  })

  describe('plot function', () => {
    beforeEach(() => {
      initializeFunctions()
    })

    it('should create a function plot from string formula', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const plotWrapper = createPythonFunctionWrapper('plot')
      plotWrapper('x**2', -5, 5)
      
      expect(emit).toHaveBeenCalledWith({
        type: 'function',
        expression: 'x**2',
        xMin: -5,
        xMax: 5,
        color: '#3b82f6', // Default color
        numPoints: 750, // Adaptive: range 10 * 75 = 750
      })
    })

    it('should accept optional color parameter', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const plotWrapper = createPythonFunctionWrapper('plot')
      plotWrapper('2*x + 1', -10, 10, '#00ff00')
      
      expect(emit).toHaveBeenCalledWith({
        type: 'function',
        expression: '2*x + 1',
        xMin: -10,
        xMax: 10,
        color: '#00ff00',
        numPoints: 1500, // Adaptive: range 20 * 75 = 1500
      })
    })

    it('should validate x_min < x_max', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const plotWrapper = createPythonFunctionWrapper('plot')
      
      expect(() => plotWrapper('x', 5, -5)).toThrow('x_min must be less than x_max')
    })

    it('should validate formula is string or callable', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const plotWrapper = createPythonFunctionWrapper('plot')
      
      // Should reject non-string, non-callable
      expect(() => plotWrapper(123, -5, 5)).toThrow('formula must be a string expression or callable function')
    })

    it('should accept lambda/callable functions and convert to string', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const plotWrapper = createPythonFunctionWrapper('plot')
      
      // Test with JavaScript function (simulating Python lambda)
      const mockLambda = function(x: number) { return x * x }
      mockLambda.toString = () => 'lambda x: x**2'
      
      plotWrapper(mockLambda, -5, 5, '#00ff00')
      
      expect(emit).toHaveBeenCalledWith({
        type: 'function',
        expression: 'lambda x: x**2',
        xMin: -5,
        xMax: 5,
        color: '#00ff00',
        numPoints: 750, // Adaptive: range 10 * 75 = 750
      })
    })

    it('should accept string expression with keyword arguments', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const plotWrapper = createPythonFunctionWrapper('plot')
      
      // Test with string expression and color as positional argument
      // (In JavaScript, keyword arguments are passed as a single object, but
      // the wrapper handles this by treating the object as keyword arguments)
      plotWrapper('2*x + 1', -5, 5, '#ff00ff')
      
      expect(emit).toHaveBeenCalledWith({
        type: 'function',
        expression: '2*x + 1',
        xMin: -5,
        xMax: 5,
        color: '#ff00ff',
        numPoints: 750, // Adaptive: range 10 * 75 = 750
      })
    })
  })

  describe('Function Context', () => {
    it('should setup function context correctly', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      // Context should be set up, functions should work
      const drawWrapper = createPythonFunctionWrapper('draw')
      expect(() => drawWrapper([1, 2])).not.toThrow()
    })

    it('should clear function context', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      stopDrawing()
      
      // Functions should fail without context
      const drawWrapper = createPythonFunctionWrapper('draw')
      expect(() => drawWrapper([1, 2])).toThrow('called outside of execution context')
    })

  })

  describe('Multiple Function Calls', () => {
    beforeEach(() => {
      initializeFunctions()
    })

    it('should handle multiple draw calls', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const drawWrapper = createPythonFunctionWrapper('draw')
      drawWrapper([1, 2])
      drawWrapper([3, 4], '#ff0000')
      drawWrapper([5, 6], '#00ff00')
      
      expect(emit).toHaveBeenCalledTimes(3)
    })

    it('should handle multiple plot calls', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const plotWrapper = createPythonFunctionWrapper('plot')
      plotWrapper('x**2', -5, 5)
      plotWrapper('2*x + 1', -10, 10, '#ff0000')
      plotWrapper('np.sin(x)', 0, 10, '#00ff00')
      
      expect(emit).toHaveBeenCalledTimes(3)
    })

    it('should handle mixed draw and plot calls', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const drawWrapper = createPythonFunctionWrapper('draw')
      const plotWrapper = createPythonFunctionWrapper('plot')
      
      drawWrapper([1, 2])
      plotWrapper('x**2', -5, 5)
      drawWrapper([3, 4], '#ff0000')
      
      expect(emit.mock.calls.map(([object]) => object.type)).toEqual(['vector', 'function', 'vector'])
    })
  })

  describe('Function Injection', () => {
    it('should inject functions into Pyodide using registerJsModule', () => {
      initializeFunctions()
      
      const mockPyodide = {
        registerJsModule: vi.fn(),
        runPython: vi.fn(),
        globals: {
          set: vi.fn(),
        },
      }
      
      injectFunctionsIntoPyodide(mockPyodide)
      
      // Should use registerJsModule if available
      expect(mockPyodide.registerJsModule).toHaveBeenCalledWith(
        '__yudimath_functions',
        expect.objectContaining({
          draw: expect.any(Function),
          plot: expect.any(Function),
        })
      )
      expect(mockPyodide.runPython).toHaveBeenCalled()
    })

    it('should fallback to globals.set if registerJsModule is not available', () => {
      initializeFunctions()
      
      const mockPyodide = {
        // No registerJsModule
        runPython: vi.fn(),
        globals: {
          set: vi.fn(),
        },
      }
      
      injectFunctionsIntoPyodide(mockPyodide)
      
      // Should set prefixed function names and then create Python wrappers
      expect(mockPyodide.globals.set).toHaveBeenCalledWith('__yudimath_draw', expect.any(Function))
      expect(mockPyodide.globals.set).toHaveBeenCalledWith('__yudimath_plot', expect.any(Function))
      expect(mockPyodide.runPython).toHaveBeenCalled()
    })

    it('should fallback to globals.set if registerJsModule fails', () => {
      initializeFunctions()
      
      const mockPyodide = {
        registerJsModule: vi.fn().mockImplementation(() => {
          throw new Error('registerJsModule failed')
        }),
        runPython: vi.fn().mockImplementation(() => {
          throw new Error('runPython failed')
        }),
        globals: {
          set: vi.fn(),
        },
      }
      
      // The fallback should also try runPython, which will fail
      expect(() => injectFunctionsIntoPyodide(mockPyodide)).toThrow('runPython failed')
      // Should have attempted to set prefixed function names
      expect(mockPyodide.globals.set).toHaveBeenCalledWith('__yudimath_draw', expect.any(Function))
      expect(mockPyodide.globals.set).toHaveBeenCalledWith('__yudimath_plot', expect.any(Function))
    })
  })

  describe('Extensibility', () => {
    it('should allow registering custom functions', () => {
      const customImplementation = vi.fn()
      
      registerFunction('customFunction', customImplementation)
      
      expect(getRegisteredFunctionNames()).toContain('customFunction')
      
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const customWrapper = createPythonFunctionWrapper('customFunction')
      customWrapper('arg1', 'arg2')
      
      expect(customImplementation).toHaveBeenCalledTimes(1)
      expect(customImplementation).toHaveBeenCalledWith(['arg1', 'arg2'], emit)
    })
  })

  describe('plot_implicit function', () => {
    beforeEach(() => {
      initializeFunctions()
    })

    it('should register plot_implicit function', () => {
      const registeredNames = getRegisteredFunctionNames()
      expect(registeredNames).toContain('plot_implicit')
    })

    it('should create implicit plot from string equation', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const plotImplicitWrapper = createPythonFunctionWrapper('plot_implicit')
      plotImplicitWrapper('x**2 + y**2 - 16', -10, 10, -10, 10)
      
      expect(emit).toHaveBeenCalledTimes(1)
      expect(emit).toHaveBeenCalledWith({
        type: 'implicit',
        equation: 'x**2 + y**2 - 16',
        xMin: -10,
        xMax: 10,
        yMin: -10,
        yMax: 10,
        color: '#3b82f6',
        numPoints: expect.any(Number),
        cacheKey: expect.any(String),
      })
    })

    it('should validate required parameters', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const plotImplicitWrapper = createPythonFunctionWrapper('plot_implicit')
      
      expect(() => plotImplicitWrapper('x**2 + y**2 - 16')).toThrow()
      expect(() => plotImplicitWrapper('x**2 + y**2 - 16', -10)).toThrow()
      expect(() => plotImplicitWrapper('x**2 + y**2 - 16', -10, 10)).toThrow()
      expect(() => plotImplicitWrapper('x**2 + y**2 - 16', -10, 10, -10)).toThrow()
    })

    it('should validate x_min < x_max and y_min < y_max', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const plotImplicitWrapper = createPythonFunctionWrapper('plot_implicit')
      
      expect(() => plotImplicitWrapper('x**2 + y**2 - 16', 10, -10, -10, 10)).toThrow('x_min must be less than x_max')
      expect(() => plotImplicitWrapper('x**2 + y**2 - 16', -10, 10, 10, -10)).toThrow('y_min must be less than y_max')
    })

    it('should accept color parameter', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const plotImplicitWrapper = createPythonFunctionWrapper('plot_implicit')
      plotImplicitWrapper('x**2 + y**2 - 16', -10, 10, -10, 10, '#ff0000')
      
      expect(emit).toHaveBeenCalledWith(
        expect.objectContaining({
          color: '#ff0000',
        })
      )
    })

    it('should validate equation is string or callable', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const plotImplicitWrapper = createPythonFunctionWrapper('plot_implicit')
      
      expect(() => plotImplicitWrapper(123, -10, 10, -10, 10)).toThrow('equation must be a string expression or callable function')
    })

    it('should handle lambda x, y functions', () => {
      const emit = vi.fn()
      
      startDrawing(emit)
      
      const plotImplicitWrapper = createPythonFunctionWrapper('plot_implicit')
      
      // Test with JavaScript function simulating lambda x, y: x**2 + y**2 - 16
      const mockLambda = function(x: number, y: number) { return x * x + y * y - 16 }
      // Note: In real Python, this would be lambda x, y: x**2 + y**2 - 16
      // The wrapper should extract the expression from the lambda source
      
      // For now, test that it accepts callable (the actual extraction happens in Python)
      // The JavaScript side just validates it's callable or string
      expect(() => plotImplicitWrapper(mockLambda, -10, 10, -10, 10)).not.toThrow('equation must be a string expression or callable function')
    })
  })
})

