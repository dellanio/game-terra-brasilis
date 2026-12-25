"""Encontra a camera da referencia para cada escultura e a deformacao fina que casa contorno e arestas."""
"""Pinta a forma a partir da referencia: camera ajustada, cor projetada no visivel, continuidade no oculto, malha leve com UV."""
import os;os.environ.setdefault('OPENBLAS_NUM_THREADS','1')
import numpy as np,trimesh,cv2,json,sys,os,time
from PIL import Image
from scipy import ndimage as ND, sparse as SP
from scipy.sparse.linalg import cg
from scipy.spatial import cKDTree
from scipy.optimize import minimize
from raster import *
RAIZ=os.path.abspath(os.path.join(os.path.dirname(__file__),'../../..'));REF=RAIZ+'/assets/concepts/'
TMP=os.environ.get('ATLAS_TMP',RAIZ+'/node_modules/.cache/atlas')
def carrega(id):
    """escultura compacta: posicao em 16 bits e indices em diferencas"""
    d=np.load(f'{RAIZ}/assets/atlas/formas/{id}.npz');V=np.cumsum(d['v'].T.astype(np.int64),0)&65535;F=np.cumsum(d['f'].T.reshape(-1).astype(np.int64)).reshape(-1,3)
    V=V*float(d['passo'])+d['base'];m=trimesh.Trimesh(V,F,process=False);m.merge_vertices();m.update_faces(m.nondegenerate_faces());m.remove_unreferenced_vertices()
    V,F=np.array(m.vertices,np.float64),np.array(m.faces,np.int64);return V-(V.min(0)+V.max(0))/2,F
def refimg(id):
    im=np.array(Image.open(REF+id+'.png').convert('RGB'));h,w=im.shape[:2];n=max(h,w);a,b=(n-h)//2,(n-w)//2
    return cv2.resize(cv2.copyMakeBorder(im,a,n-h-a,b,n-w-b,cv2.BORDER_REPLICATE),(440,440),interpolation=cv2.INTER_LANCZOS4)
def mascara(im):
    """fundo marfim + sombra: tudo ligado a borda e pouco saturado/parecido com o fundo"""
    a=im.astype(np.float32);H,W=a.shape[:2];lab=cv2.cvtColor(im,cv2.COLOR_RGB2LAB).astype(np.float32)
    gc=np.full((H,W),cv2.GC_PR_FGD,np.uint8)
    b=np.concatenate([lab[:6].reshape(-1,3),lab[:,:6].reshape(-1,3),lab[:,-6:].reshape(-1,3)]);bg=np.median(b,0)
    d=np.sqrt(((lab-bg)**2*[.35,1.6,1.6]).sum(2));gr=ND.gaussian_gradient_magnitude(lab[...,0],1.)
    fundo=(d<9)&(gr<4);l,_=ND.label(fundo);brd=np.unique(np.concatenate([l[0],l[:,0],l[:,-1],l[-1]]));fundo=np.isin(l,brd[brd>0])
    # buracos do mesmo tom, com area razoavel
    som=(np.abs(lab[...,1]-bg[1])<7)&(np.abs(lab[...,2]-bg[2])<13)&(lab[...,0]>105)&(gr<3.2);som[:int(H*.72)]=False
    l,_=ND.label(fundo|som);t=np.unique(l[fundo]);som=np.isin(l,t[t>0])&(fundo|som)
    gc[ND.binary_dilation(fundo|som,iterations=1)]=cv2.GC_PR_BGD;gc[ND.binary_erosion(fundo|som,iterations=2)]=cv2.GC_BGD
    gc[ND.binary_erosion(~(fundo|som),iterations=5)]=cv2.GC_FGD
    try:cv2.grabCut(cv2.cvtColor(im,cv2.COLOR_RGB2BGR),gc,None,np.zeros((1,65)),np.zeros((1,65)),2,cv2.GC_INIT_WITH_MASK)
    except cv2.error:pass
    m=(gc==1)|(gc==3);l,n=ND.label(m)
    if n:
        s=ND.sum(m,l,range(1,n+1));m=np.isin(l,1+np.where(s>max(60,s.max()*.004))[0])
    return m
def cam(p,N):
    # yaw,pitch,roll,escala,cx,cy,perspectiva
    return rot(p[0],p[1],p[2]),p[3]*N,p[4]*N,p[5]*N,p[6]
def projeta(V,p,N):
    R,s,cx,cy,k=cam(p,N);Q=V@R.T;w=1/(1-k*Q[:,2]);return np.stack([Q[:,0]*w*s+cx,cy-Q[:,1]*w*s,Q[:,2]*s],1)

def sombra(im,mk):
    """marca o que, no recorte, ainda parece sombra no chao (bege liso na parte baixa): nao conta no ajuste"""
    lab=cv2.cvtColor(im,cv2.COLOR_RGB2LAB).astype(np.float32);H=im.shape[0];bg=np.median(np.concatenate([lab[:6].reshape(-1,3),lab[:,:6].reshape(-1,3)]),0)
    gr=ND.gaussian_gradient_magnitude(lab[...,0],1.2);d=bg[0]-lab[...,0];ab=lab[...,1:]-bg[1:]
    beg=(d>-3)&(d<135)&(np.abs(ab[...,0]-.045*d)<8)&(ab[...,1]-.10*d<11)&(ab[...,1]>-8)&(gr<5)
    beg[:int(H*.66)]=False;l,_=ND.label(beg|~mk);t=np.unique(l[~mk]);return np.isin(l,t[t>0])&beg&mk
def render(V,F,p,N):
    P=projeta(V,p,N);z,f,b=raster(P,F,N,N);Q=V@rot(*p[:3]).T;n=np.cross(Q[F[:,1]]-Q[F[:,0]],Q[F[:,2]]-Q[F[:,0]]);n/=np.linalg.norm(n,axis=1,keepdims=True)+1e-12
    nm=np.zeros((N,N,3));k=f>=0;nm[k]=n[f[k]];nm[nm[...,2]<0]*=-1;return P,z,f,b,nm
def arestas_img(im,N,mk):
    a=cv2.GaussianBlur(im,(0,0),1.1 if N>200 else .7);lab=cv2.cvtColor(a,cv2.COLOR_RGB2LAB).astype(np.float32)
    gx=np.stack([cv2.Sobel(lab[...,c],cv2.CV_32F,1,0) for c in range(3)],-1);gy=np.stack([cv2.Sobel(lab[...,c],cv2.CV_32F,0,1) for c in range(3)],-1)
    c=(gx**2+gy**2).argmax(-1);I=np.indices(c.shape);gx=gx[I[0],I[1],c];gy=gy[I[0],I[1],c];g=np.hypot(gx,gy)
    e=cv2.Canny(cv2.cvtColor(a,cv2.COLOR_RGB2GRAY),40,100)>0;return e,np.arctan2(gy,gx),g
def arestas_mod(z,f,nm):
    N=z.shape[0];k=f>=0;zz=np.where(k,z,z[k].min()-N*.2);d=ND.gaussian_gradient_magnitude(zz,.6);nb=np.stack([ND.gaussian_filter(nm[...,c],.8) for c in range(3)],-1)
    gx=np.gradient(nb,axis=1);gy=np.gradient(nb,axis=0);gn=np.sqrt((gx**2+gy**2).sum(-1));sil=k&~ND.binary_erosion(k)
    I=np.indices(z.shape);c=(gx**2+gy**2).argmax(-1);o=np.arctan2(gy[I[0],I[1],c],gx[I[0],I[1],c]);oz=np.arctan2(ND.gaussian_filter(zz,1,order=(1,0)),ND.gaussian_filter(zz,1,order=(0,1)))
    dep=(d>N*.022)&k;cr=(gn>.2)&(gn>=ND.maximum_filter(gn,3)*.98)&k
    return sil,(dep|cr)&~ND.binary_dilation(sil,iterations=2),np.where(dep|sil,oz,o)
def ajusta(V,F,mk,im,pessoa,ini=None):
    import fast_simplification as fs
    N=104;H=mk.shape[0];amb=sombra(im,mk);lim=mk&~amb;M=cv2.resize(lim.astype(np.float32),(N,N),interpolation=cv2.INTER_AREA);W=1-cv2.resize(amb.astype(np.float32),(N,N),interpolation=cv2.INTER_AREA)
    ys,xs=np.where(lim);bb=np.array([np.quantile(xs,.0005),xs.max(),ys.min(),np.quantile(ys,.9995)])/H
    v,f=fs.simplify(V.astype(np.float32),F.astype(np.int32),target_count=9000);v=v.astype(np.float64);f=f.astype(np.int64)
    e,o,g=arestas_img(im,H,mk);DT=np.minimum(ND.distance_transform_edt(~e),12)
    luz=cv2.cvtColor(im,cv2.COLOR_RGB2LAB)[...,0].astype(np.float64);L=np.array([-.5,.65,.57])
    def ok(p):return .05<p[3]<2 and abs(p[2])<14 and -10<p[1]<48 and -.05<=p[6]<.33
    def erro(p):
        if not ok(p):return 9.
        s=raster(projeta(v,p,N),f,N,N)[1]>=0;return 1-(np.minimum(s,M)*W).sum()/(np.maximum(s,M)*W).sum()+.0006*abs(p[2])+(.004*max(0,8-p[1])+.004*max(0,p[1]-26))*.6
    def fino(p):
        _,z,ff,_,nm=render(v,f,p,H//2);sil,it,_=arestas_mod(z,ff,nm);d=DT[::2,::2][:sil.shape[0],:sil.shape[1]]
        c=d[it].mean()/12 if it.sum()>20 else 1
        k=(ff>=0)&lim[::2,::2];a=ND.gaussian_filter(np.where(k,nm@L,0),2)-ND.gaussian_filter(np.where(k,nm@L,0),14);b=ND.gaussian_filter(np.where(k,luz[::2,::2],0),2)-ND.gaussian_filter(np.where(k,luz[::2,::2],0),14)
        r=np.corrcoef(a[k],b[k])[0,1] if k.sum()>50 else 0
        return erro(p)+.55*c-.22*r
    def base(y,pt):
        Q=v@rot(y,pt).T;lo,hi=Q.min(0),Q.max(0);a,b=(bb[1]-bb[0])/(hi[0]-lo[0]),(bb[3]-bb[2])/(hi[1]-lo[1]);s=.5*min(a,b)+.25*(a+b)
        return np.array([y,pt,0,s,(bb[0]+bb[1])/2-s*(lo[0]+hi[0])/2,(bb[2]+bb[3])/2+s*(lo[1]+hi[1])/2,.08])
    ang=range(-10,101,10) if pessoa else range(0,360,12)
    c=sorted(((erro(base(y,q)),y,q) for y in ang for q in(10,22)),key=lambda t:t[0]);esc=[]
    for t in c:
        if all(min(abs(t[1]-z[1]),360-abs(t[1]-z[1]))>=(20 if pessoa else 28) for z in esc):esc.append(t)
        if len(esc)==(3 if pessoa else 6):break
    def nm_(fn,x,S,n):return minimize(fn,x,method='Nelder-Mead',options=dict(initial_simplex=np.vstack([x]+[x+np.eye(7)[i]*S for i in range(7)]),maxfev=n,xatol=1e-4,fatol=1e-4))
    res=[]
    if ini is not None:esc=[];res=[(fino(ini),ini)]
    for _,y,q in esc:
        r=nm_(erro,base(y,q),np.array([9,7,3,.03,.02,.02,.07]),220);res.append((fino(r.x),r.x))
    res.sort(key=lambda t:t[0]);out=[]
    for _,x in res[:2]:
        r=nm_(fino,x,np.array([5,5,2,.012,.01,.01,.05]),130);out.append((r.fun,r.x,erro(r.x)))
    out.sort(key=lambda t:t[0]);return out,amb
def elastico(V,F,p,mk,amb,im):
    """deformacao 2D suave que leva o contorno e as arestas da forma ate os da pintura (ICP com grade)"""
    N=im.shape[0];P,z,f,b,nm=render(V,F,p,N);sil,it,o=arestas_mod(z,f,nm);lim=mk&~amb;ct=lim&~ND.binary_erosion(lim);ct&=~ND.binary_dilation(amb,iterations=3)
    e,oi,g=arestas_img(im,N,mk);e&=lim&~ND.binary_dilation(ct,iterations=2)
    oc=np.arctan2(ND.gaussian_filter(lim*1.,1.5,order=(1,0)),ND.gaussian_filter(lim*1.,1.5,order=(0,1)))
    def pts(m,a,w):y,x=np.where(m);t=2*a[y,x];return np.stack([x,y],1).astype(float),np.stack([np.cos(t),np.sin(t)],1)*w
    A,Ao=pts(sil,o,5);B,Bo=pts(it,o,8);C,Co=pts(ct,oc,5);D,Do=pts(e,oi,8);kC=cKDTree(np.hstack([C,Co]));kD=cKDTree(np.hstack([D,Do])) if len(D)>10 else None
    X=np.vstack([A,B]);O=np.vstack([Ao,Bo]);na=len(A);U=np.zeros((N,N,2))
    def bases(X,G):
        g=X/(N/G)+1;i=np.floor(g).astype(int);t=g-i;B_=lambda t:np.stack([(1-t)**3,3*t**3-6*t**2+4,-3*t**3+3*t**2+3*t+1,t**3],-1)/6
        wx,wy=B_(t[:,0]),B_(t[:,1]);r=np.repeat(np.arange(len(X)),16);cx=np.clip(i[:,0,None]-1+np.arange(4),0,G+2);cy=np.clip(i[:,1,None]-1+np.arange(4),0,G+2)
        c=(cy[:,:,None]*(G+3)+cx[:,None,:]).reshape(-1);w=(wy[:,:,None]*wx[:,None,:]).reshape(-1);return SP.csr_matrix((w,(r,c)),(len(X),(G+3)**2))
    yy,xx=np.mgrid[:N,:N];T=np.stack([xx,yy],-1).reshape(-1,2).astype(float)
    for G,cut,lam in((3,22,.6),(3,18,.4),(5,15,.5),(5,12,.4),(8,10,.6),(8,9,.6),(12,8,.9),(12,7,.9),(16,6,1.2)):
        u=np.stack([ND.map_coordinates(U[...,c],[X[:,1],X[:,0]],order=1) for c in(0,1)],1);Y=X+u
        dA,iA=kC.query(np.hstack([Y[:na],O[:na]]));tg=np.zeros_like(X);w=np.zeros(len(X));tg[:na]=C[iA];w[:na]=np.where(dA<cut,1.,0)
        if kD is not None and len(B):dB,iB=kD.query(np.hstack([Y[na:],O[na:]]));tg[na:]=D[iB];w[na:]=np.where(dB<cut*.8,.55,0)
        S=bases(X,G);n=G+3;I=SP.identity(n);d2=SP.diags([1.,-2.,1.],[0,1,2],(n-2,n));R=SP.vstack([SP.kron(I,d2),SP.kron(d2,I)]);k=len(X)/n/n
        M_=S.T@SP.diags(w)@S+lam*k*(R.T@R)+1e-3*k*SP.identity(n*n)
        dis=np.linalg.norm(tg-Y,axis=1);w2=w/(1+(dis/4)**2);M_=S.T@SP.diags(w2)@S+lam*k*(R.T@R)*.5+2e-3*k*SP.identity(n*n)
        r=(tg-X)*w2[:,None];sol=np.stack([SP.linalg.spsolve(M_.tocsc(),S.T@r[:,c]) for c in(0,1)],1);U=(bases(T,G)@sol).reshape(N,N,2)
    return U,(P,z,f,b,nm)

def ficha(id):
    V,F=carrega(id);im=refimg(id);mk=mascara(im);return V,F,im,mk
MAQ=set('canoa ariete caravela bombarda nau galeao barcaca canhao_campanha fragata artilharia_unit canhoneira_fluvial couracado submarino trem_suprimentos blindado artilharia_pesada corveta destroier porta_avioes canoa_manao canoeiro_araguaia jangadeiro lanchao_juliano boto boitata tropa_mulas morteiro colono iara mapinguari'.split())
def camera(id):
    t=time.time();V,F,im,mk=ficha(id);N=im.shape[0];r,amb=ajusta(V,F,mk,im,id not in MAQ);p=r[0][1];U,(P,z,f,b,nm)=elastico(V,F,p,mk,amb,im)
    # segunda volta: o que sobra fora da forma na parte baixa e sombra, nao figura
    y_,x_=np.where(f>=0);q=np.round(np.stack([x_+U[y_,x_,0],y_+U[y_,x_,1]],1)).astype(int).clip(0,N-1);s_=np.zeros((N,N),bool);s_[q[:,1],q[:,0]]=1;s_=ND.binary_closing(s_,iterations=2)
    lab=cv2.cvtColor(im,cv2.COLOR_RGB2LAB).astype(np.float32);bg=np.median(lab[:6].reshape(-1,3),0);cr=lab-bg;fora=mk&~ND.binary_dilation(s_,iterations=6);fora&=(np.arange(N)[:,None]>N*.6)|((np.abs(cr)<[8,4,7]).all(-1))
    amb=ND.binary_dilation(fora,iterations=5)&mk&~ND.binary_erosion(s_,iterations=3)|amb;mk2=mk&~amb
    r,amb2=ajusta(V,F,mk2,im,id not in MAQ,p);amb=amb|amb2;p=r[0][1];U,(P,z,f,b,nm)=elastico(V,F,p,mk,amb,im)
    np.savez_compressed(TMP+'/'+id+'.cam.npz',p=p,U=U.astype(np.float32),mk=mk,amb=amb)
    g=np.full_like(im,240);k=f>=0;g[k]=(np.clip(.4+.6*(nm@np.array([-.5,.65,.57])),.2,1)[k][:,None]*[190,190,190]).astype(np.uint8)
    o=im.copy();o[~mk]=(255,0,255);o[amb]=(0,255,255);sil,it,_=arestas_mod(z,f,nm);x=(im*.6+100).astype(np.uint8)
    for m,c in((it,(0,120,0)),(sil,(255,0,0))):
        y_,x_=np.where(m);q=np.round(np.stack([x_+U[y_,x_,0],y_+U[y_,x_,1]],1)).astype(int).clip(0,N-1);x[q[:,1],q[:,0]]=c
    s=f"{id} total {r[0][0]:.3f} sil {r[0][2]:.3f} 2o {r[-1][0]:.3f}@{r[-1][1][0]:.0f} yaw {p[0]:.0f} pit {p[1]:.0f} rol {p[2]:.0f} def {np.abs(U).max():.0f}px {time.time()-t:.1f}s";print(s,flush=True)
    return cv2.resize(np.hstack([o,g,x]),(960,320)),id
