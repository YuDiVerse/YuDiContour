import { generateCanvasSetupCode } from './canvasSetup'
import { generateSimpleWrappersCode } from './simpleWrappers'
import { generatePlotWrapperCode } from './plotWrapper'
import { generatePlotParametricWrapperCode } from './plotParametricWrapper'
import { generatePlotSurfaceWrapperCode } from './plotSurfaceWrapper'
import { generatePlotImplicitWrapperCode } from './plotImplicitWrapper'
import { generatePlotImplicit3DWrapperCode } from './plotImplicit3DWrapper'

/**
 * Generates all Python wrapper code for a given access pattern.
 * This consolidates all wrapper functions into a single template.
 * 
 * @param functionAccessPattern - Pattern for accessing JavaScript functions ('module' or 'global')
 * @returns Python code string with all wrapper functions
 */
export function generateAllWrappersCode(functionAccessPattern: 'module' | 'global' = 'module'): string {
  const importStatement = functionAccessPattern === 'module' 
    ? `# Inject predefined functions into global scope
import __yudimath_functions as _yudimath
import numpy as np
`
    : `import numpy as np
`

  return `${importStatement}
${generateCanvasSetupCode()}
${generateSimpleWrappersCode(functionAccessPattern)}
${generatePlotWrapperCode(functionAccessPattern)}
${generatePlotParametricWrapperCode(functionAccessPattern)}
${generatePlotSurfaceWrapperCode(functionAccessPattern)}
${generatePlotImplicitWrapperCode(functionAccessPattern)}
${generatePlotImplicit3DWrapperCode(functionAccessPattern)}`
}

