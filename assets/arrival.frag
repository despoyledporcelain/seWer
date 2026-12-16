#version 440
layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    float progress;
    vec2 dimensions;
    vec2 focusPoint;
    vec4 accent;
};
layout(binding = 1) uniform sampler2D source;

void main() {
    vec2 uv = qt_TexCoord0;
    vec2 p = (uv - focusPoint) * dimensions;
    float dist = length(p);
    vec2 ray = p / max(1.0, dist);
    float reach = length(max(focusPoint, 1.0 - focusPoint) * dimensions);
    float t = 1.0 - pow(1.0 - progress, 1.8);

    // Low-frequency currents shear the front into uneven, merging lobes.
    // Work in screen space so the centre remains continuous.
    vec2 q = p / max(1.0, reach);
    vec2 drift = sin(q.yx * vec2(7.7, 5.3) + vec2(2.6, -3.1) * t);
    vec2 flow = q * vec2(8.7, 10.1) + drift * 1.1;
    float tide = 0.52 * sin(flow.x + 0.62 * flow.y + 2.4 * t)
               + 0.32 * sin(flow.y - 0.57 * flow.x - 1.8 * t)
               + 0.16 * sin(dot(q, vec2(16.0, 12.0)) + drift.x + 4.0 * t);
    float wave = reach * t * (1.0 - t) * 0.52 * tide;
    float d = dist - reach * (1.19 * t - 0.06) - wave;

    // Feather refraction and reflected light before the workspace boundary,
    // especially beneath the top bar. The final image stays fully opaque.
    vec2 edge = min(uv, 1.0 - uv) * dimensions;
    float falloff = smoothstep(0.0, 72.0, min(edge.x, edge.y))
                  * smoothstep(0.0, 126.0, uv.y * dimensions.y);
    float band = clamp(reach * 0.13, 52.0, 126.0);
    float w = d / band;
    float envelope = falloff * smoothstep(0.0, 0.13, t) * (1.0 - smoothstep(0.82, 1.0, t));
    float bulge = exp(-w*w*2.0) * envelope;
    float mask = 1.0 - smoothstep(-band, 0.15 * band, d);
    float rim = exp(-abs(d + 7.0) * 0.17) * envelope;
    vec2 refraction = ray * bulge * (0.18 + w * 0.24) * band;
    vec4 art = texture(source, clamp(uv - refraction / dimensions, 0.0, 1.0));
    vec3 pearl = mix(vec3(0.94, 0.95, 1.0), accent.rgb, 0.12);
    float glint = (0.065 * bulge + 0.17 * rim) * (0.72 - 0.23 * ray.y + 0.1 * tide);
    vec4 film = vec4(pearl, 1.0) * glint;
    fragColor = (film + art * (1.0 - glint) * mask) * qt_Opacity;
}
