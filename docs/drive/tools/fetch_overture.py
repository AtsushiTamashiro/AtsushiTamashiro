import sys,json,time,urllib.request,re,concurrent.futures as F,io
import pyarrow.parquet as pq, pyarrow as pa, pyarrow.compute as pc
from shapely import wkb
B='https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/'
W,S,E,N=140.0325,35.6660,140.0520,35.6795
rel,theme,typ=sys.argv[1:4]
def get(k,a=None,b=None,suffix=None):
    r=urllib.request.Request(B+k); 
    if suffix:r.add_header('Range',f'bytes=-{suffix}')
    elif a is not None:r.add_header('Range',f'bytes={a}-{b-1}')
    for i in range(4):
        try:return urllib.request.urlopen(r,timeout=60)
        except Exception as e:
            if i==3:raise
            time.sleep(1)
class H(io.RawIOBase):
    def __init__(s,k,size,tail):s.k,s.n,s.p,s.t=k,size,0,tail
    def readable(s):return True
    def seekable(s):return True
    def tell(s):return s.p
    def seek(s,o,w=0):s.p={0:o,1:s.p+o,2:s.n+o}[w];return s.p
    def read(s,n=-1):
        if n<0:n=s.n-s.p
        a,b=s.p,min(s.n,s.p+n);s.p=b
        if a>=b:return b''
        o=s.n-len(s.t)
        if a>=o:return s.t[a-o:b-o]
        return get(s.k,a,b).read()
keys=[];tok=''
while True:
    x=urllib.request.urlopen(B+f'?list-type=2&prefix=release/{rel}/theme={theme}/type={typ}/'+(f'&continuation-token={urllib.parse.quote(tok)}' if tok else ''),timeout=30).read().decode()
    keys+=[(k,int(s)) for k,s in re.findall(r'<Key>([^<]+)</Key>.*?<Size>(\d+)',x)]
    m=re.search(r'<NextContinuationToken>([^<]+)',x)
    if not m:break
    tok=m[1]
def scan(a):
    k,n=a
    import struct
    t=get(k,suffix=min(n,65536)).read();L=struct.unpack('<I',t[-8:-4])[0]+8
    if L>len(t):t=get(k,suffix=L).read()
    f=pq.ParquetFile(H(k,n,t));md=f.metadata;ci={md.schema.column(i).path:i for i in range(md.num_columns)};r=[]
    for g in range(md.num_row_groups):
        G=md.row_group(g);s=lambda c:G.column(ci['bbox.'+c]).statistics
        if s('xmin').min<=E and s('xmax').max>=W and s('ymin').min<=N and s('ymax').max>=S:r.append(g)
    out=[]
    for g in r:
        T=f.read_row_group(g);b=T['bbox'].combine_chunks()
        q=pc.and_(pc.and_(pc.less_equal(b.field('xmin'),E),pc.greater_equal(b.field('xmax'),W)),pc.and_(pc.less_equal(b.field('ymin'),N),pc.greater_equal(b.field('ymax'),S)))
        out+=T.filter(q).to_pylist()
    return out
t=time.time();R=[]
with F.ThreadPoolExecutor(24) as e:
    for o in e.map(scan,keys):R+=o
fe=[]
for r in R:
    g=wkb.loads(r.pop('geometry'));fe.append({'type':'Feature','geometry':g.__geo_interface__,'properties':r})
json.dump({'type':'FeatureCollection','features':fe},open(f'ov_{typ}.json','w'),default=str,ensure_ascii=False);print(typ,len(keys),len(fe),round(time.time()-t))
