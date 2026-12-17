#version 440
layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    vec2 dimensions;
    float progress;
    float reverseMask;
    float grip;
    vec4 accent;
};
layout(binding = 1) uniform sampler2D source;

void main() {
    vec2 uv = qt_TexCoord0;
    vec2 p = uv * dimensions - vec2(dimensions.x * 0.5, grip);
    vec2 ray = vec2(p.x * 0.78, max(0.0, p.y));
    float dist = length(ray);
    float reach = length(vec2(dimensions.x * 0.39, dimensions.y - grip));
    float t = progress;
    float envelope = 4.0 * t * (1.0 - t);
    float widthPx = clamp(dimensions.y * 0.12, 38.0, 94.0);
    vec2 q = p / max(1.0, dimensions.x);
    vec2 drift = sin(q.yx * vec2(5.8, 3.9) + vec2(2.4, -3.2) * t);
    vec2 flow = q * vec2(6.7, 5.2) + drift;
    float tide = 0.64 * sin(flow.x + 0.62 * flow.y + 2.4 * t)
               + 0.36 * sin(flow.y - 0.57 * flow.x - 1.8 * t);
    float d = dist - mix(-0.3 * widthPx, reach + widthPx, t)
            - widthPx * envelope * tide * 0.48;
    float cover = 1.0 - smoothstep(-widthPx, 0.28 * widthPx, d);
    // Both layers use the same front. The grip itself stays stationary.
    float below = smoothstep(-1.0, 6.0, p.y);
    cover = mix(1.0, cover, below);
    float mask = mix(cover, 1.0 - cover, reverseMask);
    vec2 edge = min(uv, 1.0 - uv) * dimensions;
    float lens = exp(-2.2 * d * d / (widthPx * widthPx)) * envelope * below
               * smoothstep(0.0, 24.0, min(edge.x, edge.y));
    vec2 shift = (ray / max(dist, 1.0) + drift * 0.25) * lens * (11.0 - 17.0 * reverseMask);
    vec4 texel = texture(source, clamp(uv - shift / dimensions, 0.0, 1.0));
    float sheen = lens * 0.07;
    vec4 film = vec4(mix(vec3(1.0), accent.rgb, 0.28), 1.0) * sheen;
    fragColor = (film + texel * (1.0 - sheen)) * mask * qt_Opacity;
}
