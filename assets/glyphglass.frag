#version 440
layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    float inkAlpha;
    float darkInk;
    float hover;
    float press;
    float selected;
    float primary;
    vec2 dimensions;
    vec2 pointer;
    vec4 keyLight;
    vec4 bounceLight;
};
layout(binding = 1) uniform sampler2D source;

float mask(vec2 uv) { return min(1., texture(source, uv).a / max(.001, inkAlpha)); }
float bell(float x) { return exp2(-1.44 * x * x); }

void main() {
    vec2 uv = qt_TexCoord0;
    float a = mask(uv);
    vec2 px = 1. / dimensions;
    // Sample the animated silhouette itself. A second, softer edge is
    // visible where a bright stroke crosses a translucent one.
    vec2 stepUV = px * mix(.91, 1.35, primary);
    vec4 sides = vec4(mask(uv - vec2(stepUV.x, 0)), mask(uv + vec2(stepUV.x, 0)),
                      mask(uv - vec2(0, stepUV.y)), mask(uv + vec2(0, stepUV.y)));
    vec2 diag = stepUV * .71;
    vec4 corners = vec4(mask(uv - diag), mask(uv + diag),
                        mask(uv + vec2(diag.x,-diag.y)), mask(uv + vec2(-diag.x,diag.y)));
    vec2 slope = vec2(sides.y - sides.x, sides.w - sides.z)
               + .5 * vec2(corners.y + corners.z - corners.x - corners.w,
                           corners.y + corners.w - corners.x - corners.z);
    float contrast = length(slope);
    vec2 normal = slope / max(.01, contrast);
    float rim = smoothstep(.08, 1.65, contrast / max(a, .44));
    float incidence = dot(normal, normalize(vec2(.57,.82) - pointer * hover * .85));
    float bevel = clamp(dot(1. - sides, vec4(.25)) - (1. - a), 0., 1.);

    // Two reflected lights and the slanted boundary of the bright upper face.
    float t = uv.y + .235 * (uv.x - .5) + .095 * (uv.x - .55) * (uv.x - .55)
            + hover * (.12 - .25 * pointer.y - .26 * pointer.x * (uv.x - .5)) - .19 * press;
    float shine = .34 * bell((t - .155) / .16) + .29 * bell((t - .86) / .13)
                + .10 * bell((t - .42) / .07) + .17 * (1. - smoothstep(.48,.51,t));
    float lip = rim * (.31 + .48 * max(incidence, 0.) + .16 * max(-incidence, 0.));
    if (primary > .5) {
        vec2 farUV = vec2(px.x * 3.2, 0.);
        float inner = min(min(mask(uv + farUV), mask(uv - farUV)),
                          min(mask(uv + farUV.yx), mask(uv - farUV.yx)));
        lip += .18 * (1. - inner) * (1. - rim);
    }
    float glint = clamp(lip + .65 * shine + .15 * hover, 0., 1.);
    vec3 tint = mix(keyLight.rgb, bounceLight.rgb, clamp(.18 + .67 * uv.y + .45 * selected, 0., 1.));
    vec3 glass = mix(tint * (.89 + .09 * selected), vec3(1.), glint * (1. - .76 * darkInk));
    float opacity = clamp(.53 + shine + lip - .26 * bevel + .12 * selected
                         + .09 * hover - .1 * press, 0., 1.);
    // Preserve the two tones of the arrows without losing the dimmer stroke.
    float coverage = min(1., a * 2.1);
    float alpha = mix(opacity, .97, .80 * darkInk) * mix(coverage, a, .45);
    float shadow = mask(uv - vec2(0., px.y * 1.35)) * .31 * (1. - coverage);
    fragColor = vec4(glass * alpha, alpha + shadow) * (qt_Opacity * inkAlpha);
}
