"""Rasterizador ortografico com z-buffer: devolve id da face, profundidade e baricentricas."""
import numpy as np
from numba import njit
@njit(cache=True)
def raster(P,F,W,H):
    zb=np.full((H,W),-1e9,np.float32);fi=np.full((H,W),-1,np.int32);bc=np.zeros((H,W,2),np.float32)
    for k in range(len(F)):
        a,b,c=P[F[k,0]],P[F[k,1]],P[F[k,2]]
        x0=max(0,int(np.ceil(min(a[0],b[0],c[0])-.5)));x1=min(W-1,int(np.floor(max(a[0],b[0],c[0])-.5)));y0=max(0,int(np.ceil(min(a[1],b[1],c[1])-.5)));y1=min(H-1,int(np.floor(max(a[1],b[1],c[1])-.5)))
        d=(b[0]-a[0])*(c[1]-a[1])-(c[0]-a[0])*(b[1]-a[1])
        if abs(d)<1e-12:continue
        for y in range(y0,y1+1):
            for x in range(x0,x1+1):
                px,py=x+.5,y+.5
                v=((px-a[0])*(c[1]-a[1])-(c[0]-a[0])*(py-a[1]))/d;w=((b[0]-a[0])*(py-a[1])-(px-a[0])*(b[1]-a[1]))/d
                if v<-1e-6 or w<-1e-6 or v+w>1+1e-6:continue
                z=a[2]*(1-v-w)+b[2]*v+c[2]*w
                if z>zb[y,x]:zb[y,x]=z;fi[y,x]=k;bc[y,x,0]=v;bc[y,x,1]=w
    return zb,fi,bc
def rot(yaw,pit,rol=0.):
    y,p,r=np.radians([yaw,pit,rol]);cy,sy,cp,sp,cr,sr=np.cos(y),np.sin(y),np.cos(p),np.sin(p),np.cos(r),np.sin(r)
    return np.array([[cr,-sr,0],[sr,cr,0],[0,0,1]])@np.array([[1,0,0],[0,cp,-sp],[0,sp,cp]])@np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])
def proj(V,R,s,cx,cy):
    Q=V@R.T;return np.stack([Q[:,0]*s+cx,cy-Q[:,1]*s,Q[:,2]*s],1).astype(np.float64)
def argila(V,F,R,N=400,cor=None,fc=None):
    Q=V@R.T;lo,hi=Q[:,:2].min(0),Q[:,:2].max(0);s=.92*N/max(hi-lo);c=(lo+hi)/2
    P=proj(V,R,s,N/2-c[0]*s,N/2+c[1]*s);z,f,b=raster(P,F,N,N)
    n=np.cross(Q[F[:,1]]-Q[F[:,0]],Q[F[:,2]]-Q[F[:,0]]);n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-12
    l=np.array([-.5,.7,.6]);l/=np.linalg.norm(l);sh=.42+.62*np.clip(n@l,0,1)
    im=np.full((N,N,3),.95);m=f>=0
    base=np.full((m.sum(),3),.75)
    if cor is not None:
        g=F[f[m]];w=b[m];base=cor[g[:,0]]*(1-w.sum(1))[:,None]+cor[g[:,1]]*w[:,:1]+cor[g[:,2]]*w[:,1:]
    if fc is not None:base=fc[f[m]]
    im[m]=base*sh[f[m]][:,None];return (np.clip(im,0,1)*255).astype(np.uint8)
