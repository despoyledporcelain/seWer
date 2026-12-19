#version 440
layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    float lift;
    float edgeFade;
    vec4 surface; // logical size, corner, preset
    vec4 motion;  // flow time, kick, bass travel, melodic travel
    vec4 bands;   // bass, voice, presence, brilliance
    vec4 pigment; // RGB and palette blend
    vec4 ripples; // two age/energy pairs
    vec2 currents; // treble travel and orbital phase
};

vec2 turn(vec2 p, float a) {
    return mat2(cos(a),sin(a),-sin(a),cos(a))*p;
}
float sq(float x) { return x*x; }
float glow(float x) { return 1.0/(1.0+x*x); }
float crest(float distanceAlong, vec2 hit) {
    float a = hit.x;
    float energy = hit.y*smoothstep(0.,.16,a)*(1.-smoothstep(.24,1.,a));
    float offset = distanceAlong - a*(1.55-.55*a);
    return energy*(glow(offset*15.)+.38*glow(offset*5.));
}
float pulse(float distanceAlong) {
    return crest(distanceAlong,ripples.xy)+crest(distanceAlong,ripples.zw);
}

// Grade the finished light, including particles and background. Deep tones
// keep the selected hue and the brightest speculars roll gently into white.
vec3 grade(vec3 source) {
    float lum = dot(source,vec3(.25,.62,.13));
    float peak = max(pigment.r,max(pigment.g,pigment.b));
    float chroma = peak-min(pigment.r,min(pigment.g,pigment.b));
    vec3 hue = pigment.rgb/max(.001,peak);
    float strength = smoothstep(.015,.23,chroma);
    float value = lum*(.78+.31*peak);
    vec3 base = mix(vec3(1.),hue,strength);
    vec3 shadows = mix(base,base.brg,.23*(1.-smoothstep(.02,.53,lum)));
    float gleam = smoothstep(.38,1.,lum);
    float light = lum + .24*max(0.,max(source.r,max(source.g,source.b))-lum);
    float brightness = dot(base,vec3(.25,.62,.13));
    float gain = (1.39-.47*brightness)*(.76+.32*peak);
    vec3 dyed = mix(shadows*light*gain,vec3(.94+.06*peak),gleam);
    dyed = mix(vec3(value),dyed,strength);
    return mix(source,dyed,pigment.a);
}
float hash(vec2 p) {
    vec3 q = fract(p.xyx*vec3(.1031,.1030,.0973));
    q += dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
}
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
               mix(hash(i+vec2(0,1)),hash(i+1.0),f.x),f.y);
}
float dust(vec2 p, float scale, float time) {
    vec2 cell = floor(p*scale);
    float h = hash(cell);
    vec2 v = fract(p*scale)-.18-.64*vec2(h,fract(h*79.7));
    float l = length(v);
    float r = .016+.04*sq(h);
    return glow(l/r)*(1.0-smoothstep(.08,.18,l))*(.5+.5*sin(46.3*h+time*(.8+h)));
}

// Distance and its spatial gradient travel together through the smooth union.
// Screen-space differences would quantize reflections into 2x2 pixel blocks.
vec3 joinDrops(vec3 a, vec3 b, float k) {
    float h = clamp(.5+.5*(b.x-a.x)/k,0.,1.);
    return mix(b,a,h)-vec3(k*h*(1.-h),0,0);
}
vec3 orb(vec2 delta, float radius) {
    float d = length(delta);
    return vec3(d-radius,delta/max(.0001,sqrt(.41*radius*radius+.59*d*d)));
}
mat2 shear(vec2 slope) {
    return mat2(1.,slope.y,slope.x,1.);
}

vec3 liquid(vec2 p, float t, float aa) {
    float beat = motion.y;
    float slow = t*.46+.29*motion.w;
    float spin = .14*t+.22*sin(.38*t)+.135*motion.z;
    vec2 drift = vec2(sin(.77*t+.41*motion.w),cos(.54*t+.33*motion.z));
    p -= drift*(.018+.046*bands.y);
    vec2 v = turn(p,spin)*(1.055-.096*bands.x-.091*beat);
    float squeeze = .052*sin(motion.w+t*.73)+.038*beat;
    v *= vec2(1.+squeeze,1.-squeeze);
    vec2 a1 = v.yx*3.4+vec2(.8,-.6)*t+vec2(1.7,-1.2)+.33*vec2(sin(motion.z),cos(motion.w));
    vec2 w = v+.127*sin(a1);
    mat2 jac = shear(.432*cos(a1));
    float wave = .039+.027*bands.y;
    vec2 a2 = w.yx*6.1+vec2(1.1,-.8)*t;
    jac = shear(-wave*6.1*sin(a2))*jac;
    w += wave*cos(a2);
    vec3 drop = orb(w,.61);
    drop.yz = drop.yz*jac;
    for (int i=0; i<7; ++i) {
        float j = float(i);
        float a = j*2.39+slow*(.52+.11*j)+.28*sin(j*4.3+t)+.14*sin(j*3.1+currents.y);
        float r = .795+.134*cos(j*3.5+slow+.36*motion.z)-.047*beat;
        vec2 delta = v-r*vec2(cos(a),sin(a));
        drop = joinDrops(drop,orb(delta,.036+.073*sq(sin(j*2.3+slow))+.026*bands.w),.128);
    }
    float d = drop.x;
    vec3 deep = vec3(.005,.009,.041);
    vec3 blue = vec3(.18,.216,1.);
    vec3 ice = vec3(.07,.88,1.0);
    vec3 rose = vec3(1.0,.085,.38);
    vec3 sky = mix(ice,rose,smoothstep(-.8,.8,p.x));
    vec3 bg = deep + blue*(.09*glow(length(p)*1.3)+.075*glow(d*5.0));
    bg += sky*.085*glow(d*12.0);
    vec2 farP = turn(p,.36);
    float haze = noise(farP*2.3+.04*t);
    bg += mix(blue,sky,haze)*.17*glow(3.2*(farP.y+.7*haze-.34))*haze;
    bg += .25*dust(p+vec2(.008*t,.014*t),10.0,t);
    // Defocused hollow beads on the outer edge of the wide composition.
    vec2 grid = farP*2.27+vec2(.13*t,.045*t);
    float h = hash(floor(grid));
    // Keep the entire halo inside its cell, including the drift at its extrema.
    float l = length(fract(grid)-.5-.19*sin(vec2(37.,53.)*h+.25*t));
    float lens = l-.011-.16*sq(h);
    bg += mix(blue,sky,h)*(1.-smoothstep(.19,.30,l))*smoothstep(.88,1.35,length(p))*
          (.37*glow(lens*90.)+.17*glow(lens*26.)+.16*glow(l*6.));
    float fold = dot(w,vec2(4.2,2.4)) + 2.3*sin(4.1*w.y-slow)+slow;
    float film = sin(fold)+.54*cos(6.7*w.x+3.1*w.y+t)+.28*sin(2.2*fold+.5*t);
    vec2 normal = turn(drop.yz,-spin);
    normal += .23*sin(vec2(5.,4.)*w.yx+slow+film*.52);
    vec3 n = normalize(vec3(normal,2.05*sqrt(max(.0001,-d))));
    vec3 ray = reflect(vec3(0,0,-1),n);
    float edge = 1.0-n.z;
    float phase = ray.y*.72+ray.x*.44+.19*film+.19*sin(4.0*ray.x+t);
    vec3 spectral = .54+.46*cos(4.1*phase+vec3(3.8,1.6,.2)+.55*film+slow+.52*sin(currents.x));
    vec3 body = mix(blue,rose,.5+.5*sin(fold+ray.z*2.4));
    body = mix(body,ice,smoothstep(.0,.95,ray.x-.35*film));
    vec3 c = deep + body*(.04+.54*sq(.5+.5*ray.z)) + .05*spectral;
    c += spectral*(.92*glow((phase-.22)*7.0)+.53*glow((phase+.54)*8.0));
    c += mix(ice,rose,.5+.5*ray.x)*(.75*glow(13.0*(phase+.28))+.5*edge);
    c *= .38+.62*smoothstep(-.33,.75,ray.y+.36*film);
    c += body*(.48*glow(8.*(ray.z-.25))+.77*glow(d*20.+1.4));
    c += vec3(1.0,.93,.87)*(1.47*glow(24.0*(phase-.46))+.55*glow(68.0*(phase-.56)));
    c += vec3(.55,.84,1.0)*(1.45*glow(22.0*(ray.x+.65*ray.y+.44))+.6*sq(edge));
    c += vec3(1.0,.46,.21)*glow(52.0*(phase+.76));
    c += (.5+.5*bands.z)*spectral*glow(42.0*(phase+.05));
    c += vec3(.87,.97,1.0)*glow(d*135.0);
    c += mix(ice,rose,spectral.g)*pulse(-d*1.8)*.58;
    float glint = glow(24.*(phase-.65*sin(currents.x*.86+film*.24)));
    c += (.1+.95*bands.w)*glint*vec3(.78,.97,1.);
    bg += .24*sky*pulse(d*2.)*smoothstep(.0,.08,d);
    return mix(bg,c,1.0-smoothstep(-aa,aa,d));
}

// Each strip has two hems. Their projected separation changes sign as the fabric turns.
vec3 silk(vec2 p, float t, float aa) {
    vec2 v = turn(p,-.22+.13*sin(.24*t)+.078*sin(currents.y*.63));
    float x = v.x;
    float y = v.y;
    vec3 ink = vec3(.016,.006,.035);
    vec3 violet = vec3(.505,.279,.985);
    vec3 peach = vec3(1.0,.49,.25);
    vec3 pink = vec3(1.0,.114,.40);
    vec3 c = ink + violet*.12*glow(y*2.0) + pink*.09*glow(length(p+vec2(.66,.27))*1.6);
    c += (.18+.25*bands.w)*dust(v-vec2(.028*t,.006*t),14.0,t);
    for (int i=0; i<4; ++i) {
        float j = float(i);
        float phase = t*(.35+.06*j)+j*2.21+.23*mix(motion.z,motion.w,mod(j,2.));
        float u = x*(2.14+.24*j)+phase;
        float rise = .248+.128*bands.x+.11*motion.y;
        float billow = sin(3.35*x-1.42*motion.w+j+.56*sin(t*.71));
        float path = rise*sin(u+.72*sin(.93*x-.62*t+j))
                   + .16*sin(1.5*x-phase)+.12*(j-1.5)
                   + (.026+.068*bands.y)*billow;
        float span = (.24+.14*bands.y)*sin(1.36*x-.85*phase+.54)
                   + .124*cos(2.76*x+.53*phase);
        float width = sqrt(.0016+span*span);
        float q = (y-path)/width;
        float side = span/sqrt(span*span+.003);
        float edge = abs(y-path)-width;
        float face = 1.0-smoothstep(-aa,aa,edge);
        float f = .5+.5*sin(1.91*x+.68*t+j*1.49+q*.96);
        vec3 dye = mix(violet,pink,f);
        dye = mix(dye,peach,smoothstep(.0,.97,cos(x*2.4+j-.62*t+.84*q)));
        float silkLight = .52+.48*cos(4.6*q+2.7*sin(u*.8)-.57*t);
        float thread = q*89.0+3.0*sin(9.0*q+u)+2.4*sin(q*3.8+currents.x+j);
        float fibers = .5+.36*sin(thread)+.14*sin(thread*1.73);
        float weave = mix(.45,fibers,1.0-smoothstep(1.4,4.0,fwidth(thread)));
        float s = .5+.5*q*side;
        float shine = .3+.7*sq(.5+.5*cos(u+.66*q));
        float hem = glow(edge/(.003+aa));
        float rim = glow(edge/.032);
        c *= 1.0-.56*face;
        c += dye*(.125*glow(edge/.16)+.34*rim)*shine;
        c += face*dye*(.11+.54*silkLight+.24*weave)*(.49+.51*shine);
        c += face*mix(dye,vec3(1.0,.8,.67),.36)*sq(clamp(s,0.0,1.0))*
             (.23+.48*weave+.35*bands.z)*shine;
        float run = pulse(.62*abs(x+.16*billow)+.07*j);
        float embroidery = glow(5.*sin(1.45*x-currents.x*.86+j+q*.5));
        c += dye*run*(.29*face+.66*rim);
        c += vec3(1.,.82,.74)*embroidery*bands.w*(hem+.4*face*weave);
        c += mix(dye,vec3(1,.91,.85),.7)*hem*(.24+.87*shine);
    }
    return c;
}

// Rounded four-point stars, with the same concave shoulders as the cover-flight mark.
float starShape(vec2 v) {
    vec2 q = abs(v);
    return .78*(q.x+q.y)+.94*sqrt(q.x*q.y+.003)-.81;
}
vec3 stars(vec2 p, float t, float aa) {
    float beat = motion.y;
    float b = bands.x;
    vec3 dawn = vec3(1,.51,.22);
    vec3 moon = vec3(.44,.67,1);
    vec3 iris = vec3(.437,.297,.90);
    p -= vec2(.042*sin(currents.y*.83),.033*sin(t*.79+.4*motion.w));
    vec2 v = turn(p,.38+.105*sin(.27*t)+.038*sin(motion.w));
    float r = length(v);
    float h = noise(v*2.4+vec2(.044*t,0));
    float mist = .56*h+.29*noise(v*5.6-h+.06*t)+.15*noise(v*13.0+h);
    float cloud = glow((v.y+.34*(mist-.5)+.113*sin(v.x*3.1+.36*t))*3.8);
    vec3 c = vec3(.009,.009,.038)+iris*(.03+.20*mist)*glow(r*.86);
    c += mix(iris,dawn,smoothstep(-.68,.64,v.x))*cloud*sq(mist)*.85;
    c += moon*(.35+.32*bands.w)*dust(turn(p,.014*t+.015*currents.x),28.0,t*.7);
    c += vec3(1,.92,.82)*(.73+.52*bands.w)*dust(turn(p,-.022*t-.023*currents.y),12.0,t);
    c += (.12+.7*cloud)*dust(v+vec2(.024*t,0),46.,t);
    // Pulse travels through the dust after each transient.
    c += mix(moon,iris,smoothstep(.15,1.,r))*.65*pulse((r-.18)*.9);
    vec2 sky = turn(p,-.04*t-.03*currents.y)*3.76;
    float seed = hash(floor(sky));
    vec2 spark = fract(sky)-.5-.28*sin(vec2(48.,89.)*seed);
    float blink = sq(.5+.5*sin(seed*54.+1.12*t+currents.x));
    float flare = starShape(spark/(.026+.096*blink+.043*bands.w));
    c += smoothstep(.5,.8,r)*smoothstep(.55,.87,seed)*(1.-smoothstep(.13,.21,length(spark)))*(.47+blink)*
         (vec3(1.,.96,.89)*(1.-smoothstep(-.12,.16,flare))+moon*.46*glow(length(spark)*10.));
    float size = .344+.081*b+.102*beat+.018*sin(.91*t);
    vec2 local = turn(p,.21*sin(.58*t)+.16*sin(.77*motion.w))/size;
    float d = starShape(local);
    float core = 1.0-smoothstep(-aa/size,aa/size,d);
    c += (moon*.6+iris*.5)*glow(r*3.6)*(1.0+beat*.55);
    c += vec3(1,.85,.58)*glow(d*4.8)*.52;
    c += moon*glow((d-.18)*72.)*.54;
    c += (moon+.38*dawn)*glow(d*5.)*(bands.z*.42+beat*.48);
    float facet = .5+.5*sin(3.2*local.x-4.1*local.y+.8*t);
    c = mix(c,mix(vec3(.63,.77,1),vec3(1,.95,.8),facet)+.44*glow(d*4.),core);
    c += vec3(1,.95,.84)*glow(d*28.);
    for (int i=0; i<3; ++i) {
        float j = float(i);
        float a = .44-j*.54+.24*sin(t*.4+j)+.14*sin(motion.w*.62+2.*j);
        vec2 q = turn(p,a);
        vec2 axes = vec2(.613+.175*j+.066*b+.054*beat,.28+.078*j+.096*sin(.56*t+j+.51*motion.w)+.055*bands.y);
        vec2 ring = q/axes;
        float line = (length(ring)-1.)*axes.y;
        float phase = (.27+j*.13)*t+2.43*j+.41+(.45-.09*j)*currents.y+.24*motion.z;
        vec2 sat = vec2(cos(phase),sin(phase))*axes;
        float light = .12+.86*glow(length(q-sat)*2.3);
        float tail = dot(ring,vec2(-sin(phase),cos(phase)));
        float trail = smoothstep(-.92,0.,tail)*(1.-smoothstep(0.,.08,tail))
                    *smoothstep(.35,.8,dot(ring,vec2(cos(phase),sin(phase))));
        vec3 tint = mix(moon,dawn,mod(j+1.,2.));
        c += tint*light*(.8*glow(line/(.001+aa*.65))+.32*glow(line*80.));
        c += tint*trail*(.32+.86*bands.z)*glow(line*132.);
        c += tint*.22*glow((line+.017)*420.);
        float l = length(q-sat);
        c += tint*(.63*glow(l*16.)+.16*glow(l*6.));
        float little = starShape(turn(q-sat,-a+.53*t)/(.052+.016*j+.015*bands.z));
        c += vec3(1.,.96,.89)*(1.-smoothstep(-.04,.07,little));
    }
    return c;
}

void main() {
    vec2 xy = (qt_TexCoord0-.5)*surface.xy;
    // Keep the focus clear of the transport in the full-panel cover layout.
    float scale = 2./max(1.,min(surface.x,surface.y-2.*lift));
    vec2 p = (xy+vec2(0.,lift))*scale;
    float aa = max(.0001,length(dFdx(p))*.66);
    float t = motion.x;
    vec3 rgb;
    if (surface.w < .5) rgb = liquid(p,t,aa);
    else if (surface.w < 1.5) rgb = silk(p,t,aa);
    else rgb = stars(p,t,aa);
    rgb *= 1.0-.23*smoothstep(.55,1.41,length(qt_TexCoord0*2.-1.));
    rgb = grade(1.0-exp(-rgb*1.4));
    rgb += (hash(floor(gl_FragCoord.xy))-.5)*.021;
    // Let the player background show through the sleeve, including its corners.
    float corner = min(max(surface.z,edgeFade*1.65),.5*min(surface.x,surface.y));
    vec2 delta = abs(xy)-.5*surface.xy+corner;
    float distanceToEdge = corner-length(max(delta,0.))-min(max(delta.x,delta.y),0.);
    float mask = corner < .5 ? 1. : smoothstep(-.44,max(.78,edgeFade),distanceToEdge);
    fragColor = vec4(rgb,1.0)*(mask*qt_Opacity);
}
