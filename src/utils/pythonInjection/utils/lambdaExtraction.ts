/**
 * Generates Python code for extracting lambda expressions from callable functions.
 * This utility extracts the expression part from lambda functions using inspect.getsource().
 * 
 * @param callableVarName - Name of the variable containing the callable (e.g., 'formula', 'x_func')
 * @param resultVarName - Name of the variable to store the extracted expression (e.g., 'extracted_expression', 'x_func_string')
 * @param options - Optional configuration
 * @returns Python code string that extracts the lambda expression
 */
export function generateLambdaExtractionCode(
  callableVarName: string,
  resultVarName: string,
  options: {
    debugPrint?: boolean
    debugPrefix?: string
    assignToOriginal?: boolean // If true, assigns result back to original variable
    originalVarName?: string // Variable name to assign to (if assignToOriginal is true)
  } = {}
): string {
  const {
    debugPrint = false,
    debugPrefix = '',
    assignToOriginal = false,
    originalVarName = callableVarName
  } = options

  const debugSourceLine = debugPrint
    ? `print(f"${debugPrefix}Got source: {repr(source)}")`
    : ''
  const debugExtractedLine = debugPrint
    ? `print(f"${debugPrefix}Extracted expression: {repr(${resultVarName})}")`
    : ''
  const assignLine = assignToOriginal
    ? `${originalVarName} = ${resultVarName}  # Use extracted expression`
    : ''

  // Code is inserted into try blocks, which are at different indentation levels
  // Most are at 8 spaces (try block), so code should be at 12 spaces
  // But plotParametric2D has try at 12 spaces, so code should be at 16 spaces
  // We'll use 16 spaces to be safe (works for both - extra indentation is fine in Python)
  const indent = '                ' // 16 spaces for code inside try block
  const indentInner = '                    ' // 20 spaces for code inside if blocks
  const indentInner2 = '                        ' // 24 spaces for code inside nested if
  
  return `${indent}import inspect
${indent}source = inspect.getsource(${callableVarName})
${debugSourceLine ? indent + debugSourceLine : ''}
${indent}# Extract the expression from lambda x: expression or lambda x, y: expression
${indent}if 'lambda' in source:
${indentInner}# Find the part after 'lambda' 
${indentInner}lambda_part = source.split('lambda', 1)[1]
${indentInner}# Remove variable name(s) and colon - handle cases like "lambda x:" or "lambda x, y:"
${indentInner}if ':' in lambda_part:
${indentInner2}expr = lambda_part.split(':', 1)[1].strip()
${indentInner2}# Clean up: remove trailing commas, parentheses, whitespace, newlines
${indentInner2}expr = expr.rstrip(',').rstrip(')').rstrip().strip()
${indentInner2}# Remove any leading/trailing quotes
${indentInner2}while (expr.startswith('"') and expr.endswith('"')) or (expr.startswith("'") and expr.endswith("'")):
${indentInner2}    expr = expr[1:-1].strip()
${indentInner2}# Remove newlines and extra whitespace
${indentInner2}expr = ' '.join(expr.split())
${indentInner2}${resultVarName} = expr
${debugExtractedLine ? indentInner2 + debugExtractedLine : ''}
${assignLine ? indentInner2 + assignLine : ''}
${indentInner}else:
${indentInner}    raise ValueError("Could not find ':' in lambda")
${indent}else:
${indent}    raise ValueError("Not a lambda function")`
}

/**
 * Generates Python code for extracting lambda expressions with a simpler error handling
 * (no debug prints, silent failure). Used in plot_parametric for x_func and y_func.
 */
export function generateSimpleLambdaExtractionCode(
  callableVarName: string,
  resultVarName: string,
  assignToOriginal: boolean = true,
  originalVarName?: string
): string {
  return generateLambdaExtractionCode(callableVarName, resultVarName, {
    debugPrint: false,
    assignToOriginal,
    originalVarName: originalVarName || callableVarName
  })
}

