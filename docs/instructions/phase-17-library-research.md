# Phase 17.1: 3D Rendering Library Research

## Research Date
2024-12-19

## Options Evaluated

### 1. Three.js
**Pros:**
- Mature and well-established (10+ years)
- Excellent documentation and large community
- Strong TypeScript support with official @types/three
- Good balance of features and ease of use
- Active development and maintenance
- Extensive examples and tutorials
- Works well with React (can use react-three-fiber for React integration)
- Moderate bundle size (~500KB minified, ~150KB gzipped for core)
- Good performance for most use cases
- Supports both WebGL and WebGL2

**Cons:**
- Larger bundle size than raw WebGL
- Some overhead for simple use cases
- Learning curve for advanced features

**Bundle Size:**
- Core library: ~500KB minified, ~150KB gzipped
- With common helpers: ~600-700KB minified, ~200KB gzipped

**TypeScript Support:**
- Official @types/three package
- Full type definitions
- Good IDE support

**React Integration:**
- Can be used directly with React
- Optional: react-three-fiber for declarative React components
- Optional: @react-three/drei for common helpers

**Browser Compatibility:**
- WebGL 1.0: All modern browsers
- WebGL 2.0: Most modern browsers (fallback to WebGL 1.0 available)

### 2. Babylon.js
**Pros:**
- Feature-rich (PBR materials, physics, animations, etc.)
- Excellent performance
- Good documentation
- TypeScript support
- Active development

**Cons:**
- Larger bundle size (~1MB+ minified)
- More complex API
- Steeper learning curve
- More features than needed for this project
- Less commonly used than Three.js

**Bundle Size:**
- Core: ~1MB+ minified, ~300KB+ gzipped
- Significantly larger than Three.js

**TypeScript Support:**
- Built-in TypeScript definitions
- Good type coverage

**React Integration:**
- Can be used with React
- Less common React integration patterns

### 3. Raw WebGL
**Pros:**
- Smallest bundle size (no library overhead)
- Maximum control
- No external dependencies
- Can optimize for specific use cases

**Cons:**
- Very complex to implement
- Requires significant WebGL knowledge
- More code to write and maintain
- No built-in helpers (cameras, lights, materials, etc.)
- Would significantly slow down development
- Higher risk of bugs and compatibility issues

**Bundle Size:**
- No library overhead
- But requires writing all rendering code from scratch

**TypeScript Support:**
- WebGL types available
- But need to write all type definitions

**React Integration:**
- Direct integration possible
- But requires more boilerplate

## Decision: Three.js

### Rationale

1. **Balance of Features and Complexity**: Three.js provides the right balance of features needed for 3D visualization (cameras, lights, materials, geometries) without being overly complex.

2. **Mature and Stable**: 10+ years of development means it's battle-tested and stable.

3. **Community and Documentation**: Large community means easier problem-solving and extensive documentation/examples.

4. **TypeScript Support**: Excellent TypeScript support with official type definitions.

5. **Bundle Size**: Reasonable bundle size (~150KB gzipped for core) - acceptable for the features provided.

6. **React Compatibility**: Works well with React, and optional react-three-fiber provides declarative React components if needed.

7. **Performance**: Good performance for visualization use cases (not gaming, but sufficient for mathematical visualization).

8. **Development Speed**: Will significantly speed up development compared to raw WebGL.

9. **Maintenance**: Active maintenance and updates.

10. **Learning Curve**: Moderate learning curve - easier than raw WebGL, simpler than Babylon.js for our use case.

### Bundle Size Impact

- Current bundle: ~718KB (197KB gzipped)
- With Three.js core: ~868KB (347KB gzipped) - estimated
- Impact: +150KB gzipped is acceptable for 3D capabilities
- Can use code splitting to load 3D features only when needed

### Integration Strategy

1. **Direct Integration**: Use Three.js directly (not react-three-fiber initially) for more control
2. **Conditional Loading**: Load Three.js only when 3D mode is enabled (code splitting)
3. **Type Safety**: Use @types/three for full TypeScript support
4. **Progressive Enhancement**: 2D mode works without Three.js, 3D mode loads Three.js on demand

### Browser Compatibility

- WebGL 1.0: Supported in all modern browsers (Chrome, Firefox, Safari, Edge)
- WebGL 2.0: Supported in most modern browsers (fallback to WebGL 1.0)
- Mobile: Supported on modern mobile browsers
- Graceful degradation: Can detect WebGL support and show message if unavailable

## Conclusion

**Selected: Three.js**

Three.js is the best choice for this project because it provides:
- The right balance of features and complexity
- Excellent TypeScript support
- Good documentation and community
- Reasonable bundle size
- Fast development velocity
- Proven stability and performance

The bundle size increase is acceptable given the capabilities it provides, and we can mitigate it with code splitting to load 3D features only when needed.

