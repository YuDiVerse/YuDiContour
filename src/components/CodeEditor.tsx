import { useEffect, useRef } from 'react'
import editorModule from 'react-simple-code-editor'
import { highlight, languages } from 'prismjs'
import 'prismjs/components/prism-python'
import 'prismjs/themes/prism-tomorrow.css'

// The package is CommonJS. Vite gives its whole module object, Vitest gives the default export.
const Editor = (editorModule as unknown as { default?: typeof editorModule }).default ?? editorModule

const DEFAULT_CODE = `import math
import numpy as np
from scipy import linalg

# Predefined functions available:
# - draw(vector, color?) - Draw a vector from origin
# - plot(formula, x_min, x_max, color?, num_points?) - Plot a function
`

interface CodeEditorProps {
  code: string
  onCodeChange: (code: string) => void
  placeholder?: string
}

export function CodeEditor({ code, onCodeChange, placeholder = DEFAULT_CODE }: CodeEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const preRef = useRef<HTMLPreElement | null>(null)
  const lineNumbersRef = useRef<HTMLDivElement | null>(null)

  // Sync scroll between textarea and line numbers
  useEffect(() => {
    const editorContainer = editorRef.current
    if (!editorContainer) {
      return
    }

    const textarea = editorContainer.querySelector('textarea') as HTMLTextAreaElement
    const pre = editorContainer.querySelector('pre') as HTMLPreElement
    const lineNumbers = lineNumbersRef.current
    
    if (!textarea || !pre) {
      return
    }

    textareaRef.current = textarea
    preRef.current = pre

    const syncHeights = () => {
      if (textarea && pre) {
        const savedScrollTop = textarea.scrollTop
        const savedScrollLeft = textarea.scrollLeft
        
        const textareaHeight = textarea.clientHeight
        
        pre.style.setProperty('height', `${textareaHeight}px`, 'important')
        void pre.offsetHeight
        
        const afterSet = pre.clientHeight
        
        if (Math.abs(afterSet - textareaHeight) > 0.1) {
          pre.style.setProperty('max-height', `${textareaHeight}px`, 'important')
          pre.style.setProperty('min-height', `${textareaHeight}px`, 'important')
          void pre.offsetHeight
        }
        
        if (textarea.scrollTop !== savedScrollTop || textarea.scrollLeft !== savedScrollLeft) {
          textarea.scrollTop = savedScrollTop
          textarea.scrollLeft = savedScrollLeft
        }
      }
    }
    
    syncHeights()
    const resizeObserver = new ResizeObserver(() => {
      const savedScrollTop = textarea.scrollTop
      const savedScrollLeft = textarea.scrollLeft
      syncHeights()
      if (textarea.scrollTop !== savedScrollTop || textarea.scrollLeft !== savedScrollLeft) {
        textarea.scrollTop = savedScrollTop
        textarea.scrollLeft = savedScrollLeft
      }
    })
    resizeObserver.observe(textarea)
    
    const heightSyncInterval = setInterval(() => {
      if (textarea && pre && Math.abs(pre.clientHeight - textarea.clientHeight) > 0.1) {
        syncHeights()
      }
    }, 500)

    const handleScroll = () => {
      if (!textarea) return
      
      const scrollTop = textarea.scrollTop
      const scrollLeft = textarea.scrollLeft
      
      if (lineNumbers) {
        const lineNumbersContent = lineNumbers.querySelector('.code-editor-line-numbers-content') as HTMLElement
        if (lineNumbersContent) {
          lineNumbersContent.style.transform = `translateY(-${scrollTop}px)`
        }
      }
      
      if (pre) {
        const clientHeightDiff = pre.clientHeight - textarea.clientHeight
        let finalScrollTop: number
        
        if (Math.abs(clientHeightDiff) < 1) {
          finalScrollTop = scrollTop
        } else {
          const adjustedScrollTop = Math.max(0, scrollTop - clientHeightDiff)
          const maxPreScrollTop = pre.scrollHeight - pre.clientHeight
          finalScrollTop = Math.min(adjustedScrollTop, maxPreScrollTop)
        }
        
        pre.scrollTop = finalScrollTop
        pre.scrollLeft = scrollLeft
      }
    }
    
    const handleSelectionChange = () => {
      if (textarea && pre) {
        // Selection change handler
      }
    }
    
    document.addEventListener('selectionchange', handleSelectionChange)
    textarea.addEventListener('click', handleSelectionChange)
    textarea.addEventListener('keyup', handleSelectionChange)
    textarea.addEventListener('focus', handleSelectionChange)

    textarea.addEventListener('scroll', handleScroll, { passive: true })
    
    return () => {
      textarea.removeEventListener('scroll', handleScroll)
      resizeObserver.disconnect()
      clearInterval(heightSyncInterval)
      document.removeEventListener('selectionchange', handleSelectionChange)
      textarea.removeEventListener('click', handleSelectionChange)
      textarea.removeEventListener('keyup', handleSelectionChange)
      textarea.removeEventListener('focus', handleSelectionChange)
    }
  }, [])

  // Handle Tab key to insert spaces (Python standard: 4 spaces)
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Tab') {
      e.preventDefault()
      const target = e.currentTarget as HTMLTextAreaElement
      const start = target.selectionStart
      const end = target.selectionEnd
      const value = code
      
      if (start !== end) {
        const lines = value.split('\n')
        const startLine = value.substring(0, start).split('\n').length - 1
        const endLine = value.substring(0, end).split('\n').length - 1
        
        if (e.shiftKey) {
          for (let i = startLine; i <= endLine; i++) {
            if (lines[i].startsWith('    ')) {
              lines[i] = lines[i].substring(4)
            } else if (lines[i].startsWith('\t')) {
              lines[i] = lines[i].substring(1)
            }
          }
        } else {
          for (let i = startLine; i <= endLine; i++) {
            lines[i] = '    ' + lines[i]
          }
        }
        
        const newValue = lines.join('\n')
        const newStart = start + (e.shiftKey ? -4 : 4)
        const newEnd = end + (endLine - startLine + 1) * (e.shiftKey ? -4 : 4)
        
        onCodeChange(newValue)
        
        setTimeout(() => {
          target.setSelectionRange(newStart, newEnd)
        }, 0)
      } else {
        const newValue = value.substring(0, start) + '    ' + value.substring(end)
        onCodeChange(newValue)
        
        setTimeout(() => {
          target.setSelectionRange(start + 4, start + 4)
        }, 0)
      }
    }
  }

  return (
    <div 
      ref={editorRef}
      className="flex-1 relative border border-border rounded bg-bg-primary flex" 
      style={{ minHeight: 0, overflow: 'hidden' }}
    >
      {/* Line numbers */}
      <div 
        ref={lineNumbersRef}
        className="code-editor-line-numbers flex-shrink-0"
        style={{ overflow: 'hidden' }}
      >
        <div className="code-editor-line-numbers-content">
          {code.split('\n').map((_, index) => (
            <div key={index} className="code-editor-line-number">
              {index + 1}
            </div>
          ))}
        </div>
      </div>
      <div className="flex-1 relative" style={{ minHeight: 0, overflow: 'hidden' }}>
        <Editor
          value={code}
          onValueChange={onCodeChange}
          onKeyDown={handleKeyDown}
          highlight={(code) => highlight(code, languages.python, 'python')}
          padding={12}
          style={{
            fontFamily: '"Fira Code", "Fira Mono", "Consolas", "Monaco", "Courier New", monospace',
            fontSize: 14,
            lineHeight: 1.5,
            outline: 'none',
            width: '100%',
            height: '100%',
            backgroundColor: '#0f172a',
            display: 'block',
          }}
          textareaClassName="code-editor-textarea"
          preClassName="code-editor-pre"
          placeholder={placeholder}
          tabSize={4}
          insertSpaces={true}
        />
      </div>
    </div>
  )
}

