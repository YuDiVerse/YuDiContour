interface ExecutionControlsProps {
  isReady: boolean
  isRunning: boolean
  isExecuting: boolean
  onRun: () => void
}

export function ExecutionControls({
  isReady,
  isRunning,
  isExecuting,
  onRun,
}: ExecutionControlsProps) {
  return (
    <div className="mt-4 flex gap-2">
      <button
        onClick={onRun}
        disabled={!isReady || isRunning || isExecuting}
        className={`flex-1 px-4 py-2 rounded-lg transition-colors text-sm font-medium ${
          !isReady || isRunning || isExecuting
            ? 'bg-bg-secondary text-text-secondary cursor-not-allowed'
            : 'bg-primary text-white hover:bg-blue-600'
        }`}
      >
        {isRunning || isExecuting ? 'Running...' : 'Run'}
      </button>
    </div>
  )
}

