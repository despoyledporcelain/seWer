#version 440
layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    vec4 geometryPx;
    vec4 dynamics;
    vec4 fronts;
    vec4 forces;
    vec4 pigment;
};

// Signed distance to the outside of the player in device-independent pixels.
// The transparent centre never adds a tint to the cover or to HyperGlass.
void main() {
    vec2 p = (qt_TexCoord0 - 0.5) * geometryPx.xy;
    vec2 extent = geometryPx.xy * 0.5 - geometryPx.z;
    vec2 q = abs(p) - extent + geometryPx.w;
    float d = length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - geometryPx.w;
    if (d <= 0.0) {
        fragColor = vec4(0.0);
        return;
    }
    float bass = dynamics.x;
    float strike = dynamics.y;
    float reach = dynamics.w;
    float field = exp(-d / (reach * (0.135 + 0.11*bass + 0.11*strike)));
    float light = field * (0.19 + 0.15*bass + 0.21*strike);
    float pearl = 0.0;
    for (int i = 0; i < 3; ++i) {
        float t = fronts[i];
        if (t >= 1.0 || forces[i] <= 0.0) continue;
        float phase = t*4.4 + float(i)*2.1;
        float tide = sin(dot(p, vec2(0.024,0.017)) + phase)
                   + 0.55*sin(dot(p, vec2(-0.035,0.046)) - phase*1.52);
        float advance = t*(2.0-t);
        float radius = reach * (0.58 + 0.36*forces[i]) * advance;
        float x = d - radius - tide * reach * 0.065 * sin(t*3.141593);
        float width = 4.0 + 8.0*t + 1.3*tide;
        float crest = exp(-abs(x)*0.45);
        float body = exp(-abs(x+width*0.52)/width);
        float fade = forces[i] * smoothstep(0.0,0.10,t) * (1.0-smoothstep(0.18,1.0,t));
        light += fade * (0.36*body + 0.24*crest);
        pearl += fade * (0.65*crest + 0.10*body);
    }
    float alpha = min(0.80, light*dynamics.z) * smoothstep(0.0,1.5,d)
                * (1.0-smoothstep(reach*0.90,geometryPx.z-2.0,d));
    vec3 rgb = mix(pigment.rgb, vec3(1.0), clamp(pearl,0.0,1.0));
    fragColor = vec4(rgb*alpha,alpha) * qt_Opacity;
}
