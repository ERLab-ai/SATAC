// Test-only harness; not a production entry point.
import {useState} from 'react';
import {createRoot} from 'react-dom/client';
import H3PlaceCard from '../../src/H3PlaceCard';

const q=new URLSearchParams(location.search);
function Fixture(){
 const [cell,setCell]=useState(q.get('first')??'');
 const [release,setRelease]=useState('fixture-release-a');
 const [dated,setDated]=useState(false);
 const [lens,setLens]=useState('all');
 return <>
 <button data-testid="first" onClick={()=>setCell(q.get('first')??'')}>First</button>
 <button data-testid="second" onClick={()=>setCell(q.get('second')??'')}>Second</button>
 <button data-testid="empty" onClick={()=>setCell(q.get('empty')??'')}>Unassigned</button>
 <button data-testid="release" onClick={()=>setRelease(v=>v.endsWith('a')?'fixture-release-b':'fixture-release-a')}>Release</button>
 <button data-testid="dated" onClick={()=>setDated(v=>!v)}>Historical</button>
 <H3PlaceCard cell={cell} release={release} active theme="all" dated={dated} certainty="any" lens={lens} onLens={setLens} onArticle={()=>{}} onClose={()=>{}}/>
 </>;
}
createRoot(document.getElementById('root')!).render(<Fixture/>);
