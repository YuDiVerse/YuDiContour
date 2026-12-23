interface ExecutionResultProps {
  showLoading: boolean
  isRunning: boolean
  isExecuting: boolean
  localExecutionResult: { success: boolean; error?: string | any } | null
  executionResult: { success: boolean; error?: string } | null
}

export function ExecutionResult({
  showLoading,
  isRunning,
  isExecuting,
  localExecutionResult,
  executionResult,
}: ExecutionResultProps) {
  return (
    <>
      {/* Loading indicator during execution */}
      {showLoading && (
        <div className="mt-4 mb-2 p-3 bg-primary/10 border border-primary/30 rounded-lg flex items-center gap-3">
          <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
          <span className="text-sm text-primary font-medium">Executing Python code...</span>
        </div>
      )}
      
      {/* Execution result messages - ONLY show manual execution errors, not auto-execution errors */}
      {localExecutionResult && !localExecutionResult.success && (
        <div className="mt-4 mb-2 p-3 rounded-lg text-sm bg-error/20 border border-error/50 text-error">
          <div>
            <div className="font-medium mb-2 flex items-center gap-2">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-4 h-4"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              Execution Error
            </div>
            <div className="text-xs mt-1 font-mono bg-error/10 p-2 rounded-sm border border-error/20 break-all whitespace-pre-wrap max-h-32 overflow-y-auto code-editor-error-message">
              {(() => {
                const err = localExecutionResult.error
                if (typeof err === 'string') {
                  return err
                } else if (err != null) {
                  if (typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
                    return err.message
                  }
                  const str = String(err)
                  return str !== '[object Object]' ? str : 'Unknown error occurred'
                }
                return 'Unknown error occurred'
              })()}
            </div>
          </div>
        </div>
      )}
      
      {/* Success message - only show when not loading */}
      {executionResult && executionResult.success && !showLoading && !isRunning && !isExecuting && (
        <div className="mt-4 mb-2 p-3 rounded-lg text-sm bg-success/20 border border-success/50 text-success">
          <div className="flex items-center gap-2">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-4 h-4"
            >
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
            <span>Code executed successfully</span>
          </div>
        </div>
      )}
    </>
  )
}

