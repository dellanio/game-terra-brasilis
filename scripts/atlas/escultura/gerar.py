"""python3 scripts/atlas/escultura/gerar.py [ids...]  ->  assets/atlas/fonte/<id>.glb (malhas "tabuleiro" e "perto" com UV e textura)
Opcoes: --so-pintura reaproveita a camera ja ajustada; --folha <png> grava uma prancha de conferencia em volta da peca."""
import sys,io,json,os,struct,time
from pintura import *
from multiprocessing import Pool
FONTE=RAIZ+'/assets/atlas/fonte'
def webp(tex,q):
    b=io.BytesIO();Image.fromarray(tex).save(b,'WEBP',quality=q,method=6);return b.getvalue()
def empacota(id):
    """GLB quantizado, sem compressao Meshopt: abre direto no Blender"""
    blob=b'';views=[];acc=[];meshes=[];nodes=[];imgs=[]
    def view(x,alvo=None,passo=None):
        nonlocal blob
        blob+=b'\0'*(-len(blob)%4);v=dict(buffer=0,byteOffset=len(blob),byteLength=len(x))
        if alvo:v['target']=alvo
        if passo:v['byteStride']=passo
        blob+=x;views.append(v);return len(views)-1
    def a(x,tipo,comp,alvo,passo=None,**k):acc.append(dict(bufferView=view(x.tobytes(),alvo,passo),componentType=comp,count=len(x) if tipo!='SCALAR' else x.size,type=tipo,**k));return len(acc)-1
    for i,(nome,arq,q) in enumerate((('tabuleiro','.leve.npz',84),('perto','.perto.npz',86))):
        d=np.load(TMP+'/'+id+arq);v=d['v'].astype(np.float32);n=d['n'].astype(np.float32);s=(255*np.clip(1.04-.42*d['ao'],.6,1)).round().astype(np.uint8);cor=np.stack([s,s,s,np.full_like(s,255)],1)
        lo=v.min(0);e=float(np.ptp(v,axis=0).max());Q=np.zeros((len(v),4),np.uint16);Q[:,:3]=np.round((v-lo)/e*65535);nn=np.zeros((len(v),4),np.int8);nn[:,:3]=np.round(n*127)
        at=dict(POSITION=a(Q,'VEC3',5123,34962,passo=8,normalized=True,min=(Q[:,:3].min(0)/1).tolist(),max=(Q[:,:3].max(0)/1).tolist()),NORMAL=a(nn,'VEC3',5120,34962,passo=4,normalized=True),TEXCOORD_0=a(np.round(np.clip(d['uv'],0,1)*65535).astype(np.uint16),'VEC2',5123,34962,normalized=True),COLOR_0=a(cor,'VEC4',5121,34962,normalized=True))
        meshes.append(dict(name=nome,primitives=[dict(attributes=at,indices=a(d['f'].astype(np.uint16).ravel(),'SCALAR',5123,34963),material=i)]));nodes.append(dict(mesh=i,name=nome,translation=lo.tolist(),scale=[e]*3));imgs.append(dict(bufferView=view(webp(d['tex'],q)),mimeType='image/webp',name=nome))
    g=dict(asset=dict(version='2.0',generator='Terra Brasilis / escultura'),extensionsUsed=['EXT_texture_webp','KHR_mesh_quantization'],extensionsRequired=['EXT_texture_webp','KHR_mesh_quantization'],scene=0,scenes=[dict(nodes=[0,1])],nodes=nodes,meshes=meshes,materials=[dict(name=m['name'],doubleSided=True,pbrMetallicRoughness=dict(baseColorTexture=dict(index=i),metallicFactor=0,roughnessFactor=.8)) for i,m in enumerate(meshes)],textures=[dict(extensions=dict(EXT_texture_webp=dict(source=i))) for i in(0,1)],images=imgs,accessors=acc,bufferViews=views,buffers=[dict(byteLength=len(blob)+(-len(blob)%4))])
    j=json.dumps(g,separators=(',',':')).encode();j+=b' '*(-len(j)%4);blob+=b'\0'*(-len(blob)%4)
    open(f'{FONTE}/{id}.glb','wb').write(struct.pack('<5I',0x46546c67,2,28+len(j)+len(blob),len(j),0x4e4f534a)+j+struct.pack('<2I',len(blob),0x4e4942)+blob)
def faz(a):
    id,so=a;t=time.time()
    try:
        if not so or not os.path.exists(TMP+'/'+id+'.cam.npz'):camera(id)
        m=pinta(id,2990);empacota(id);print(id,json.dumps(m),round(time.time()-t,1),'s',flush=True);return id,m,mostra(id)
    except Exception:
        import traceback;traceback.print_exc();print('FALHOU',id,flush=True);return None
if __name__=='__main__':
    arg=sys.argv[1:];so='--so-pintura' in arg;folha=arg[arg.index('--folha')+1] if '--folha' in arg else None;ids=[x for x in arg if x[0]!='-' and x!=folha];fichas=json.load(open(RAIZ+'/assets/atlas/fichas.json'))
    os.makedirs(TMP,exist_ok=True);os.makedirs(FONTE,exist_ok=True)
    with Pool(min(4,os.cpu_count())) as Q:R=[r for r in Q.map(faz,[(i,so) for i in(ids or fichas)],1) if r]
    if folha:Image.fromarray(np.vstack([r[2] for r in R])).save(folha)
    print(len(R),'fontes gravadas em assets/atlas/fonte')
