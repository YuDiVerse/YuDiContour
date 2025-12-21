/**
 * Generates Python code for canvas information setup.
 * This code initializes canvas variables used for screen-resolution-aware sampling.
 * 
 * @returns Python code string that sets up canvas information variables
 */
export function generateCanvasSetupCode(): string {
  return `# Canvas information for screen-resolution-aware sampling (updated before each execution)
try:
    _canvas_width = __yudimath_canvas_width
    _canvas_height = __yudimath_canvas_height
    _pixels_per_unit = __yudimath_pixels_per_unit
    _is_slider_change = __yudimath_is_slider_change
except:
    # Fallback if not available
    _canvas_width = 1920
    _canvas_height = 1080
    _pixels_per_unit = 100
    _is_slider_change = False
`
}

