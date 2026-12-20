/* Float32 CPU kernels for Audio-JEPA-base and V-JEPA 2 ViT-L. Zig 0.13.0:
   zig cc -target wasm32-freestanding -O3 -msimd128 -ffp-contract=off -fno-builtin -nostdlib -Wl,--no-entry -Wl,--export=__heap_base -Wl,--export-memory -Wl,--strip-all -o docs/web/jepa-kernels.wasm artwork/jepa-kernels.c
   Rows must be multiples of 4 and channel dimensions multiples of 256. */
#include <wasm_simd128.h>
#define API(n) __attribute__((export_name(#n)))
typedef float vec __attribute__((vector_size(16)));
#define load4(p) ((vec)wasm_v128_load(p))
#define store4(p,x) wasm_v128_store(p,(v128_t)(x))
#define splat(x) ((vec)wasm_f32x4_splat(x))

// Panel of eight output channels, 256 input coefficients each, shared by all rows.
static float panel[256*8] __attribute__((aligned(64)));
API(linear) void linear(const float *restrict input,const float *restrict weight,
                        const float *bias,float *restrict output,int rows,int in,int out,int step){
 for(int off=0;off<in;off+=256){
  for(int j=0;j<out;j+=8){
   for(int k=0;k<256;k++){
    const float *w=weight+j*in+off+k;
    for(int q=0;q<8;q++)panel[k*8+q]=w[q*in];
   }
   for(int i=0;i<rows;i+=4){
    const float *a=input+i*in+off;
    float *c=output+i*step+j;
    vec b0=load4(bias+j),b1=load4(bias+j+4);
    vec c00=b0,c01=b1,c10=b0,c11=b1,c20=b0,c21=b1,c30=b0,c31=b1;
    if(off){
     c00=load4(c);c01=load4(c+4);
     c10=load4(c+step);c11=load4(c+step+4);
     c20=load4(c+2*step);c21=load4(c+2*step+4);
     c30=load4(c+3*step);c31=load4(c+3*step+4);
    }
    for(int k=0;k<256;k++){
     vec w0=load4(panel+k*8),w1=load4(panel+k*8+4);
     vec v=splat(a[k]);c00+=v*w0;c01+=v*w1;
     v=splat(a[in+k]);c10+=v*w0;c11+=v*w1;
     v=splat(a[2*in+k]);c20+=v*w0;c21+=v*w1;
     v=splat(a[3*in+k]);c30+=v*w0;c31+=v*w1;
    }
    store4(c,c00);store4(c+4,c01);
    store4(c+step,c10);store4(c+step+4,c11);
    store4(c+2*step,c20);store4(c+2*step+4,c21);
    store4(c+3*step,c30);store4(c+3*step+4,c31);
   }
  }
 }
}
API(norm) void norm(const float *x,float *y,const float *w,const float *b,int n,int d,float eps){
 for(int i=0;i<n;++i,x+=d,y+=d){
  double m=0,var=0;
  for(int j=0;j<d;j++)m+=x[j];
  float mean=m/d;
  for(int j=0;j<d;j++){float f=x[j]-mean;var+=f*f;}
  float inv=1.0f/__builtin_sqrtf((float)(var/d)+eps);
  for(int j=0;j<d;j+=4)
   store4(y+j,(load4(x+j)-splat(mean))*splat(inv)*load4(w+j)+load4(b+j));
 }
}
API(add) void add(float *x,const float *delta,int count){
 for(int i=0;i<count;i+=4)store4(x+i,load4(x+i)+load4(delta+i));
}
// Exponential of non-positive values, with range reduction.
static inline float expneg(float x){
 if(x<=-85.0f)return 0;
 int n=(int)(1.4426950408889634f*x-.5f);
 float r=(x-n*.693145751953125f)-n*.00000142860682f;
 union {unsigned u;float f;} power={.u=(unsigned)(n+127)<<23};
 return power.f*(1+r*(.5f*r+1+r*r*(.1666666667f+r*(.0416666667f+r*(.0083333333f+r*(.0013888889f+r*.0001984127f))))));
}
API(gelu) void gelu(float *x,int count){
 for(int i=0;i<count;i++){
  float v=x[i],z=__builtin_fabsf(v)*.7071067811865475f;
  float t=1/(1+.3275911f*z);
  float tail=.5f*t*(.254829592f+t*(-.284496736f+t*(1.421413741f+t*(-1.453152027f+t*1.061405429f))))*expneg(-z*z);
  x[i]=v*(v<0?tail:1-tail);
 }
}
API(attend) void attend(float *qkv,float *out,int batch,int tokens,int d,const float *phase){
 const int stride=d*3;
 for(int b=0;b<batch;b++,qkv+=stride*tokens,out+=tokens*d){
  if(phase){
   for(int i=0;i<tokens;i++){
    const float *cs=phase+i*120;
    for(int j=0;j<2*d;j+=64){
     float *x=qkv+i*stride+j;
     for(int k=0;k<60;k+=2){
      float a=x[k],u=x[k+1];
      x[k]=cs[k]*a-cs[k+60]*u;
      x[k+1]=cs[k+1]*u+cs[k+61]*a;
     }
    }
   }
  }
  for(int h=0;h<d;h+=64){
   float p[100];
   for(int i=0;i<tokens;i++){
    const float *q=qkv+i*stride+h;
    float hi=-__builtin_inff(),sum=0;
    for(int j=0;j<tokens;j++){
     const float *k=qkv+j*stride+d+h;
     vec v=splat(0);
     for(int l=0;l<64;l+=4)v+=load4(q+l)*load4(k+l);
     float val=(v[0]+v[1]+v[2]+v[3])*.125f;
     if(val>hi)hi=val;
     p[j]=val;
    }
    for(int j=0;j<tokens;j++){p[j]=expneg(p[j]-hi);sum+=p[j];}
    float *y=out+i*d+h;
    for(int k=0;k<64;k+=8){
     vec s0=splat(0),s1=splat(0);
     for(int j=0;j<tokens;j++){
      const float *v=qkv+j*stride+2*d+h+k;
      vec a=splat(p[j]);s0+=load4(v)*a;s1+=load4(v+4)*a;
     }
     store4(y+k,s0/splat(sum));store4(y+k+4,s1/splat(sum));
    }
   }
  }
 }
}
