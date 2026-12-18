#version 440
layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    float radiusPx;
    float frost;
    float shade;
    vec2 dimensions;
    vec4 base;
    vec4 accent;
};

void main() {
    vec2 uv = qt_TexCoord0;
    vec2 p = uv * dimensions;
    float r = min(radiusPx, min(dimensions.x, dimensions.y) * 0.5);
    vec2 q = abs(p - dimensions * 0.5) - dimensions * 0.5 + r;
    float inside = r - length(max(q, vec2(0.0))) - min(max(q.x, q.y), 0.0);
    float aa = max(fwidth(inside), 0.2);
    float coverage = smoothstep(-0.5 * aa, 0.5 * aa, inside);
    float bevel = 1.0 - smoothstep(0.45, 1.0 + aa, inside);
    vec2 a = (uv - vec2(0.11, -0.07)) * vec2(1.05, 1.32);
    vec2 b = (uv - vec2(0.96, 1.05)) * vec2(1.42, 1.14);
    float bloom = max(0.0, 1.0 - dot(a,a));
    float bounce = max(0.0, 1.0 - dot(b,b));
    float haze = smoothstep(0.0, 1.0, frost);
    float light = 0.093 * haze * (1.0 - 0.45 * shade);
    float rim = bevel * (0.045 + 0.21 * (1.0 - uv.y) * (1.0 - uv.x));
    float edgeLight = exp(-max(0.0, inside) / 4.5);
    float reflected = 0.5 + 0.5 * cos(5.2 * (uv.x + uv.y) - 0.6);
    rim += edgeLight * (0.024 + 0.108 * reflected) * (1.0 - 0.35 * haze);
    float grain = fract(52.982 * fract(dot(floor(p), vec2(0.06711056, 0.00583715)))) - 0.5;
    vec3 rgb = base.rgb + (accent.rgb * bloom * bloom + accent.bgr * bounce * bounce * 0.53) * light;
    rgb += vec3(haze * (grain * 0.025 + 0.082) + rim);
    float film = haze * (0.51 + 0.09 * bloom + 0.05 * bounce);
    float alpha = 1.0 - (1.0 - base.a) * (1.0 - film) * (1.0 - rim);
    fragColor = vec4(clamp(rgb, vec3(0.0), vec3(alpha)), alpha) * (coverage * qt_Opacity);
}
