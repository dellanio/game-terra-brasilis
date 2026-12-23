"""Pinta a escultura a partir da referencia, continua a pintura no lado oculto e assa os dois niveis de detalhe."""
from camera import *
import pymeshlab as ML
import xatlas
from skimage import color as KC
RET=json.load(open(RAIZ+'/assets/atlas/retoques.json'))
def direcoes(n):
    i=np.arange(n)+.5;ph=np.arccos(1-2*i/n);th=np.pi*(1+5**.5)*i;return np.stack([np.cos(th)*np.sin(ph),np.cos(ph),np.sin(th)*np.sin(ph)],1)
def base_dir(d):
    u=np.array([0,1.,0]) if abs(d[1])<.95 else np.array([1.,0,0]);x=np.cross(u,d);x/=np.linalg.norm(x);return np.stack([x,np.cross(d,x),d])
def casca(V,F,n=64,N=420):
    """tira o que nunca se ve de fora e devolve a oclusao por vertice"""
    vis=np.zeros(len(F),bool);R=np.linalg.norm(V,axis=1).max();s=N*.49/R;ac=np.zeros(len(V));pe=np.zeros(len(V));nv=trimesh.Trimesh(V,F,process=False).vertex_normals
    for d in direcoes(n):
        B=base_dir(d);Q=V@B.T;P=np.stack([Q[:,0]*s+N/2,N/2-Q[:,1]*s,Q[:,2]*s],1);z,f,_=raster(P,F,N,N);vis[np.unique(f[f>=0])]=1
        c=np.clip(nv@d,0,1)*(1.3 if d[1]>-.2 else .5);x=P[:,0].astype(int).clip(0,N-1);y=P[:,1].astype(int).clip(0,N-1);ac+=c*(P[:,2]>z[y,x]-2.2);pe+=c
    v=np.zeros(len(V),bool);v[F[vis].ravel()]=1;k=v[F].any(1);return k,ac/np.maximum(pe,1e-6)
def compacta(V,F,*A):
    u,i=np.unique(F,return_inverse=True);return (V[u],i.reshape(-1,3))+tuple(a[u] for a in A)
def kmeans(X,k,it=25):
    r=np.random.RandomState(3);C=X[[r.randint(len(X))]]
    for _ in range(k-1):
        d=cKDTree(C).query(X)[0]**2;C=np.vstack([C,X[r.choice(len(X),p=d/d.sum())]])
    for _ in range(it):
        l=cKDTree(C).query(X)[1];C=np.stack([X[l==i].mean(0) if (l==i).any() else C[i] for i in range(k)])
    return C,l
def simetria(V,nv,giros=(0,90)):
    """plano vertical que melhor espelha a forma; devolve a reflexao"""
    r=np.random.RandomState(1);i=r.choice(len(V),min(5000,len(V)),replace=False);k=cKDTree(V)
    def ref(X,n,p):a=np.radians(p[0]);u=np.array([np.cos(a),0,np.sin(a)]);return X-2*((X@u)-p[1])[:,None]*u,n-2*(n@u)[:,None]*u
    def e(p):
        X,n=ref(V[i],nv[i],p);d,j=k.query(X,distance_upper_bound=.12);ok=np.isfinite(d);q=np.full(len(i),.12);q[ok]=np.minimum(.12,d[ok]+.05*(1-(nv[j[ok]]*n[ok]).sum(1)));return q.mean()
    c=sorted((e((a,0.)),a) for a in giros)[:2]
    R=[minimize(e,(a,0.),method='Nelder-Mead',options=dict(initial_simplex=[(a,0.),(a+7,0.),(a,.05)],maxfev=45)) for _,a in c];b=min(R,key=lambda t:t.fun);return (lambda X,n:ref(X,n,b.x)),b.fun,b.x,k
def pinta(id,tri,lado=512,oculto=None):
    V,F=carrega(id);im=refimg(id);d=np.load(TMP+'/'+id+'.cam.npz');p,U,mk,amb=d['p'],d['U'].astype(float),d['mk'],d['amb'];N=im.shape[0]
    k,ao=casca(V,F);V,F,ao=compacta(V,F[k],ao)
    hi=trimesh.Trimesh(V,F,process=False);nv=np.array(hi.vertex_normals)
    Rr=rot(*p[:3]);nc=nv@Rr.T;S=2;P=projeta(V,p,N);z,f,_=raster(P*S,F,N*S,N*S)
    # cor limpa: o fundo recebe a cor da figura mais proxima; sombra tambem nao conta
    LB=cv2.cvtColor(im,cv2.COLOR_RGB2LAB).astype(np.float32);fundo=np.median(LB[:6].reshape(-1,3),0);liso=ND.binary_opening((np.abs(LB-fundo)<[9,4,6]).all(-1)&(ND.gaussian_gradient_magnitude(LB[...,0],1.)<2.5),iterations=2);claro=(np.abs(LB-fundo)<[34,7,12]).all(-1);franja=ND.binary_dilation(amb|~mk,iterations=7,mask=claro|amb|~mk);lim=ND.binary_erosion(mk&~amb&~franja,iterations=2)&~ND.binary_dilation(liso,iterations=2);lim&=~(any('semFundo' in q for q in RET.get(id,[]))&claro);ix=ND.distance_transform_edt(~lim,return_distances=False,return_indices=True);lab=KC.rgb2lab(im[ix[0],ix[1]]/255.)
    borda=ND.gaussian_gradient_magnitude(np.where(z>-1e8,z,z[z>-1e8].min()-40),1.)>9;perto=ND.binary_dilation(borda,iterations=2)
    def olha(X,n,rigor=True):
        q=projeta(X,p,N);xi=(q[:,0]*S).astype(int).clip(0,N*S-1);yi=(q[:,1]*S).astype(int).clip(0,N*S-1);nz=(n@Rr.T)[:,2]
        v=(q[:,2]*S>z[yi,xi]-3.5-3*np.clip(1/np.maximum(nz,.15)-1,0,3))&(nz>(.2 if rigor else .08))
        if rigor:v&=~perto[yi,xi]
        u=np.stack([ND.map_coordinates(U[...,c],[q[:,1],q[:,0]],order=1,mode='nearest') for c in(0,1)],1);w=q[:,:2]+u
        c=np.stack([ND.map_coordinates(lab[...,i],[w[:,1],w[:,0]],order=1,mode='nearest') for i in range(3)],1);a=lim[w[:,1].round().astype(int).clip(0,N-1),w[:,0].round().astype(int).clip(0,N-1)]
        return v,c,a
    vv,cor,dentro=olha(V,nv);vv&=dentro
    vv&=~((ao>.62)&(cor[:,0]<24)&(cor[:,1:]**2).sum(1).__lt__(150))
    ref,es,px,kV=simetria(V,nv);corte=[q['cabeca'] for q in RET.get(id,[]) if 'cabeca' in q]
    if corte:
        # cabeca virada: espelha pelo plano dela, nao pelo do corpo ou da montaria
        y0=V[:,1].min()+corte[0]*np.ptp(V[:,1]);t0=V[:,1]>y0;rc=simetria(V[t0]-(o0:=V[t0].mean(0)),nv[t0],(0,30,60,90,120,150))[0];rb=ref
        if any('semRosto' in q for q in RET[id]):rc=lambda X,n:(X+99,n)
        def ref(X,n):
            A,a=rb(X,n);B,b=rc(X-o0,n);m=(X[:,1]>y0)[:,None];return np.where(m,B+o0,A),np.where(m,b,a)
    es=1. if any(q.get('semEspelho') for q in RET.get(id,[])) else es;lx=.055 if es<.03 else .035 if es<.05 else .02 if es<1 else -1
    def espelho(X,n):
        Y,m=ref(X,n);d_,j=kV.query(Y);v,c,a=olha(V[j],nv[j]);return v&a&(d_<lx)&((nv[j]*m).sum(1)>.55),c,j
    # retoques de autoria: pinceladas no lado oculto (vista, posicao, raio e cor)
    man=np.zeros(n_:=len(V),bool);mc=np.zeros((n_,3));bruto=False
    for q in RET.get(id,[]):
        if 'cor' not in q:continue
        cl_=KC.rgb2lab(np.array([[int(q['cor'][i:i+2],16)/255 for i in(1,3,5)]]))[0]
        if 'faixa' in q:
            # faixa horizontal, em fracoes da altura: linha-d'agua, casco, conves (face: lado ou cima)
            h_=(V[:,1]-V[:,1].min())/np.ptp(V[:,1]);t_=(h_>=q['faixa'][0])&(h_<q['faixa'][1])&((nv[:,1]>.6) if q.get('face')=='cima' else (nv[:,1]<.6));t_&=~vv|bool(q.get('cobre'));man|=t_;mc[t_]=cl_;continue
        R_=rot(p[0]+q['vista'][0],p[1]+q['vista'][1],p[2]);Q=V@R_.T;lo,hi_=Q.min(0),Q.max(0);e_=.9/max(hi_[0]-lo[0],hi_[1]-lo[1]);c_=(lo+hi_)/2;W_=300;P_=np.stack([(.5+(Q[:,0]-c_[0])*e_)*W_,(.5-(Q[:,1]-c_[1])*e_)*W_,Q[:,2]*e_*W_],1);_,fq,_=raster(P_,F,W_,W_)
        for x_,y_ in q['pontos']:
            f_=fq[min(W_-1,int(y_*W_)),min(W_-1,int(x_*W_))]
            if f_<0:print('retoque fora da figura',id,x_,y_);continue
            t_=(np.linalg.norm(V-V[F[f_]].mean(0),axis=1)<q['raio'])&((nv@R_.T)[:,2]>-.1);t_&=~vv|bool(q.get('cobre'));man|=t_;mc[t_]=cl_
    # luz pintada: aproxima L = L0(material) * sombra(normal) e devolve parte dela
    C,l=kmeans(cor[vv]*[.45,1,1],9);A=np.zeros(len(V),int);A[vv]=l
    Lz=np.clip(nc@(np.array([-.5,.65,.57])),-.3,1);a_=[];
    for i in range(9):
        m=l==i
        if m.sum()>200:
            q=np.polyfit(Lz[vv][m],cor[vv][m,0],1)[0];a_.append((q/max(cor[vv][m,0].mean(),8),m.sum()))
    g=np.clip(np.average([x[0] for x in a_],weights=[x[1] for x in a_]),0,.5) if a_ else .2
    luz=lambda n:1+.62*g*(np.clip((n@Rr.T)@np.array([-.5,.65,.57]),-.3,1)-.62)
    cor[:,0]=np.clip(cor[:,0]/luz(nv),0,99)
    ev,ec,ej=espelho(V,nv);ev&=~vv&vv[ej];ev&=~man;cor[ev]=cor[ej[ev]];vv=vv|ev|man;cor[man]=mc[man]
    # rotulos -> passeio aleatorio pela malha, com vinco concavo caro
    K=13;C,l=kmeans(cor[vv]*[.36,1,1],K);E=hi.edges_unique;ea,eb=E[:,0],E[:,1];dv=V[eb]-V[ea];le=np.linalg.norm(dv,axis=1)+1e-9
    conc=np.clip(((nv[eb]-nv[ea])*dv).sum(1)/le,None,0)*-1;w=np.exp(-9*conc)/(le/np.median(le)).clip(.3,3)+1e-5
    n=len(V);W=SP.coo_matrix((np.r_[w,w],(np.r_[ea,eb],np.r_[eb,ea])),(n,n)).tocsr()
    # costura entre partes que se tocam sem compartilhar vertice
    nn=cKDTree(V).query(V,k=5);i0=np.repeat(np.arange(n),4);j0=nn[1][:,1:].ravel();W=W+SP.coo_matrix((np.full(len(i0),2e-4),(i0,j0)),(n,n))+SP.coo_matrix((np.full(len(i0),2e-4),(j0,i0)),(n,n))
    L=SP.diags(np.asarray(W.sum(1)).ravel())-W;h=np.where(~vv)[0];s=np.where(vv)[0];Y=np.zeros((len(s),K));Y[np.arange(len(s)),l]=1
    # palpite fraco: atras, o material que domina a frente na mesma altura e posicao (menos pele na cabeca)
    Lm=np.zeros((K,110,110));sx=np.clip(P[s]/4,0,109).astype(int);np.add.at(Lm,(l,sx[:,1],sx[:,0]),1);Lm=np.stack([ND.gaussian_filter(np.minimum(q_,3),2.6) for q_ in Lm])
    hx=np.clip(P[h]/4,0,109).astype(int);un=Lm[:,hx[:,1],hx[:,0]].T.copy();alt=(P[h,1]-P[:,1].min())/np.ptp(P[:,1]);pele=(C[:,1]>9)&(C[:,2]>14)&(C[:,2]<48)&(C[:,1]<34)
    un[np.ix_(alt<.42,pele)]=0;un=un**2;un/=un.sum(1,keepdims=True)+1e-6;pu=max([q.get('palpite',0) for q in RET.get(id,[])]+[0])*np.median(W.diagonal()+np.asarray(W.sum(1)).ravel());pu=pu*(un.max(1)>.3)+1e-12
    Lh=L.tocsr()[h];A_=(Lh[:,h]+SP.diags(pu+1e-7*pu.max())+1e-7*SP.identity(len(h))).tocsr();B=-(Lh[:,s]@Y)+un*pu[:,None];M=SP.diags(1/A_.diagonal())
    X=np.stack([cg(A_,B[:,i],M=M,rtol=2e-3,maxiter=400)[0] for i in range(K)],1);lh=X.argmax(1);fin=cor.copy()
    for i in range(K):
        m=lh==i;sv=s[l==i]
        if m.any() and len(sv):
            kq=min(24,len(sv));_,j=cKDTree(V[sv]).query(V[h[m]],k=kq);c=cor[sv][j.reshape(m.sum(),-1)];o_=np.argsort(c[...,0],1);c=np.take_along_axis(c,o_[...,None],1);fin[h[m]]=c[:,int(c.shape[1]*.45):int(c.shape[1]*.9)+1].mean(1)
    # suaviza so o oculto, dentro do mesmo rotulo
    lab_v=np.zeros(n,int);lab_v[s]=l;lab_v[h]=lh
    Av=np.zeros(n);np.add.at(Av,F.ravel(),np.repeat(hi.area_faces/3,3))
    sm=lab_v[ea]==lab_v[eb];_,cc=SP.csgraph.connected_components(SP.coo_matrix((np.ones(sm.sum()),(ea[sm],eb[sm])),(n,n)),directed=False);ca_=np.bincount(cc,Av);ho=np.zeros(n,bool);ho[h]=1;nh=np.bincount(cc,ho)/np.bincount(cc)
    ruim=(ca_[cc]<Av.sum()*.0016)&(nh[cc]>.5)&ho
    if ruim.any():
        bo=np.where(~ruim)[0];_,q_=cKDTree(np.hstack([V[bo],nv[bo]*.05])).query(np.hstack([V[ruim],nv[ruim]*.05]));fin[ruim]=fin[bo[q_]];lab_v[ruim]=lab_v[bo[q_]]
    cu=np.zeros(n);q_=((nv[eb]-nv[ea])*dv).sum(1)/le**1.0;np.add.at(cu,ea,q_);np.add.at(cu,eb,q_);cu/=np.maximum(np.bincount(np.r_[ea,eb],minlength=n),1);cu/=np.percentile(np.abs(cu),92)+1e-9;same=None
    same=(lab_v[ea]==lab_v[eb]);G=SP.coo_matrix((np.ones(same.sum()*2),(np.r_[ea[same],eb[same]],np.r_[eb[same],ea[same]])),(n,n)).tocsr();dg=np.maximum(np.asarray(G.sum(1)).ravel(),1)
    for _ in range(14):
        t=(G@fin)/dg[:,None];fin[h]=.4*fin[h]+.6*t[h]
    fin[h,0]=np.clip(fin[h,0]*(.8+.24*np.clip(1-ao[h],0,1))+np.clip(cu[h],-1,1)*5,2,97)
    sp,sf=trimesh.sample.sample_surface(hi,420000,seed=1);sn=np.array(hi.face_normals)[sf];ksp=cKDTree(sp);kd=cKDTree(V)
    def nivel(tri,lado):
        for al_ in(tri,int(tri*.95),int(tri*.85)):
            ms=ML.MeshSet();ms.add_mesh(ML.Mesh(V,F));ms.meshing_decimation_quadric_edge_collapse(targetfacenum=al_,qualitythr=.1,preservenormal=False,optimalplacement=True,planarquadric=False);mm_=ms.current_mesh();t=trimesh.Trimesh(mm_.vertex_matrix(),mm_.face_matrix(),process=True)
            if len(t.faces)<=tri:break
        t.update_faces(t.nondegenerate_faces());t.remove_unreferenced_vertices();lv,lf=np.array(t.vertices),np.array(t.faces)
        _,j=kd.query(lv,k=12);fn=np.array(t.vertex_normals);wn=np.clip((nv[j]*fn[:,None]).sum(-1),0,None)**2+1e-6;ln=(nv[j]*wn[...,None]).sum(1);ln/=np.linalg.norm(ln,axis=1,keepdims=True)+1e-9;ln=np.where((ln*fn).sum(1,keepdims=True)>.2,ln*.65+fn*.35,fn);ln/=np.linalg.norm(ln,axis=1,keepdims=True)+1e-9
        at=xatlas.Atlas();at.add_mesh(lv.astype(np.float32),lf.astype(np.uint32),ln.astype(np.float32));co=xatlas.ChartOptions();co.max_iterations=2;po=xatlas.PackOptions();po.resolution=lado;po.padding=3;po.bilinear=True;po.bruteForce=False;at.generate(co,po);vm,fx,uv=at[0];uv=np.array(uv);
        fx=fx.astype(np.int64);ps,nn_=lv[vm],ln[vm]
        # assa
        H=lado;Z=np.zeros(len(uv));PP=np.stack([uv[:,0]*H,uv[:,1]*H,Z],1);_,tf,bc=raster(PP.astype(np.float64),fx,H,H);m=tf>=0;g_=fx[tf[m]];b=bc[m];bb=np.stack([1-b.sum(1),b[:,0],b[:,1]],1)[...,None];X=(ps[g_]*bb).sum(1);Nn=(nn_[g_]*bb).sum(1);Nn/=np.linalg.norm(Nn,axis=1,keepdims=True)+1e-9
        # ponto correspondente na forma densa
        _,j=ksp.query(X,k=6);dt=(sn[j]*Nn[:,None]).sum(-1);best=np.where(dt>.25,0,1).argmin(1);j=j[np.arange(len(X)),best]
        Xh=sp[j];nh=sn[j];_,kv=kd.query(Xh,k=3);wv=1/(np.linalg.norm(V[kv]-Xh[:,None],axis=-1)+1e-4);wv/=wv.sum(1,keepdims=True);suave=(nv[kv]*wv[...,None]).sum(1);suave/=np.linalg.norm(suave,axis=1,keepdims=True)+1e-9
        va,ca,da=olha(Xh,suave);va&=da&~man[kv[:,0]];Y,mY=ref(Xh,suave);dY,jY=ksp.query(Y);v2,c2,d2=olha(sp[jY],nv[kV.query(sp[jY])[1]]);v2&=d2&(dY<lx)&((sn[jY]*mY).sum(1)>.45)&~va&ev[kv[:,0]];ca[v2]=c2[v2];orig=va.copy();va=va|v2;ca[:,0]=np.clip(ca[:,0]/luz(suave),0,99);cb=(fin[kv]*wv[...,None]).sum(1);tx=np.zeros((H,H,3));al=np.zeros((H,H));tx[m]=np.where(va[:,None],ca,cb);
        mm=ND.binary_dilation(~m,iterations=1);ii=ND.distance_transform_edt(~m,return_distances=False,return_indices=True);tx=tx[ii[0],ii[1]]
        rgb=(np.clip(KC.lab2rgb(tx),0,1)*255).round().astype(np.uint8);ls=ND.map_coordinates(np.zeros((2,2)),[[0],[0]])
        return dict(v=ps,n=nn_,uv=uv,f=fx,tex=rgb,ao=ao[kd.query(ps)[1]]),orig,v2
    A1,orig,v2=nivel(tri,384);A2,_,_=nivel(8000,512)
    mt=dict(yaw=float(p[0]),tri=[len(A1['f']),len(A2['f'])],vis=float(orig.mean()),esp=float(v2.mean()),sim=round(float(es),4),plano=[round(float(x),2) for x in px],g=float(g))
    np.savez_compressed(TMP+'/'+id+'.leve.npz',**A1);np.savez_compressed(TMP+'/'+id+'.perto.npz',**A2);json.dump(mt,open(TMP+'/'+id+'.meta.json','w'));return mt
def mostra(id,nv_='.perto.npz',N=300,vistas=((0,0),(-60,8),(120,8),(180,8),(0,55))):
    d=np.load(TMP+'/'+id+nv_);v,n,uv,f,tex=d['v'],d['n'],d['uv'],d['f'],d['tex']/255.;p=np.load(TMP+'/'+id+'.cam.npz')['p'];o=[cv2.resize(refimg(id),(N,N),interpolation=cv2.INTER_AREA)]
    for dy,dp in vistas:
        q=p.copy();q[0]+=dy;q[1]=q[1]+dp if dy or dp else q[1];M=N*2
        if dy or dp:R=rot(*q[:3]);Q=v@R.T;lo,hi=Q.min(0),Q.max(0);q[3]=.9/max(hi[0]-lo[0],hi[1]-lo[1]);q[4]=.5-q[3]*(lo[0]+hi[0])/2;q[5]=.5+q[3]*(lo[1]+hi[1])/2;q[6]=0
        P=projeta(v,q,M);_,t,bc=raster(P,f,M,M);k=t>=0;b=np.stack([1-bc[k].sum(1),bc[k][:,0],bc[k][:,1]],1)[...,None];u=(uv[f[t[k]]]*b).sum(1);nn=(n[f[t[k]]]*b).sum(1)@rot(*q[:3]).T
        H=tex.shape[0];c=np.stack([ND.map_coordinates(tex[...,i],[u[:,1]*H-.5,u[:,0]*H-.5],order=1) for i in range(3)],1);s=.74+.34*np.clip(nn@np.array([-.5,.65,.57]),0,1)
        im=np.full((M,M,3),[.99,.96,.9]);im[k]=np.clip(c*s[:,None],0,1);o.append(cv2.resize((im*255).astype(np.uint8),(N,N),interpolation=cv2.INTER_AREA))
    o=np.hstack(o);cv2.putText(o,id,(4,14),0,.45,(0,0,0),1);return o
