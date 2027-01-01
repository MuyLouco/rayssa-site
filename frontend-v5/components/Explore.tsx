"use client";
import React,{useEffect,useRef,useState} from "react";
import {Activity,ArrowRight,BookOpen,Check,ChevronRight,Code2,Copy,Dice5,Gamepad2,Heart,Layers,MessageCircle,Moon,RefreshCw,Search,Send,Sparkles,Star,Sun,Terminal,Type,Zap} from "lucide-react";

type Section="simulator"|"catalog"|"tools"|"arcade";
const sections=[{id:"simulator",title:"Simulador",description:"Converse com a Rayssa em modo de teste.",icon:Terminal},
 {id:"catalog",title:"Comandos",description:"Descubra recursos e atalhos do bot.",icon:BookOpen},
 {id:"tools",title:"Ferramentas",description:"Texto, organização e sorteio.",icon:Layers},
 {id:"arcade",title:"Arcade",description:"Partidas rápidas no navegador.",icon:Gamepad2}] as const;
const commands=[
 {name:"ping",category:"Informações",description:"Confira a resposta do bot.",demo:true},
 {name:"hora",category:"Informações",description:"Consulte a data e a hora.",demo:true},
 {name:"prefixo",category:"Informações",description:"Veja o prefixo dos comandos.",demo:true},
 {name:"site",category:"Informações",description:"Abra o portal da Rayssa.",demo:true},
 {name:"menu",category:"Informações",description:"Veja o menu de comandos.",demo:true},
 {name:"jogos",category:"Jogos",description:"Descubra os jogos do bot.",demo:true},
 {name:"velha",category:"Jogos",description:"Jogue uma partida de velha.",demo:true},
 {name:"memoria",category:"Jogos",description:"Encontre os pares de símbolos.",demo:true},
 {name:"wordle",category:"Jogos",description:"Tente descobrir a palavra secreta.",demo:false},
 {name:"quiz",category:"Jogos",description:"Responda perguntas em sequência.",demo:false},
 {name:"forca",category:"Jogos",description:"Adivinhe a palavra por letras.",demo:false},
 {name:"enquete",category:"Grupos",description:"Crie uma votação no grupo.",demo:false},
 {name:"admins",category:"Grupos",description:"Consulte os administradores.",demo:false},
 {name:"infobv",category:"Grupos",description:"Conheça o menu de boas-vindas.",demo:false},
 {name:"sticker",category:"Mídia",description:"Transforme uma imagem em figurinha.",demo:false},
 {name:"toimg",category:"Mídia",description:"Converta uma figurinha em imagem.",demo:false},
 {name:"totext",category:"Mídia",description:"Extraia texto de uma imagem.",demo:false},
] as const;
const normalize=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const allowed=sections.map(s=>s.id);
const pickInitial=():Section=>{if(typeof window==="undefined")return "simulator";const s=new URLSearchParams(location.search).get("tool");return allowed.includes(s as Section)?s as Section:"simulator"};
const copy=async(text:string)=>{try{await navigator.clipboard.writeText(text);return true}catch{return false}};
function SmallButton({children,onClick,disabled=false}:{children:React.ReactNode;onClick:()=>void;disabled?:boolean}){return <button type="button" className="button secondary exploreSmall" onClick={onClick} disabled={disabled}>{children}</button>}
function SectionCard({title,subtitle,action,children}:{title:string;subtitle?:string;action?:React.ReactNode;children:React.ReactNode}){return <section className="explorePanel"><header className="explorePanelHead"><div><h2>{title}</h2>{subtitle&&<p>{subtitle}</p>}</div>{action}</header>{children}</section>}
function Demo({initial,onArcade}:{initial:string;onArcade:()=>void}){
 const [input,setInput]=useState(initial),[history,setHistory]=useState<{command:string;response:string}[]>([]); 
 const messageRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{const el=messageRef.current;if(el)el.scrollTop=el.scrollHeight},[history.length]);
 const run=(raw:string)=>{
  const value=raw.trim().slice(0,100);if(!value)return;
  const name=normalize(value.replace(/^[#!]/,"").split(/\s+/)[0]);
  let response="";
  switch(name){
   case "ping":response="Pong! Simulador local ativo. Nenhuma chamada ao bot foi feita.";break;
   case "hora":response="Horário do seu dispositivo: "+new Date().toLocaleString("pt-BR");break;
   case "prefixo":response="Prefixo de exemplo: # — experimente #menu.";break;
   case "site":response="Você já está no portal Rayssa! Explore os recursos no menu acima.";break;
   case "menu":response="INFORMAÇÕES: #ping, #hora, #prefixo, #site\nJOGOS: #jogos, #velha, #memoria";break;
   case "jogos":response="Arcade: Jogo da velha e Memória. Abra a aba Arcade para jogar.";break;
   case "velha":case "memoria":response="Abra o Arcade para uma partida local. Não é necessário estar num grupo.";break;
   default:response=commands.some(c=>c.name===name)?"Este comando precisa do WhatsApp ou de recursos que não serão acionados neste ambiente.":"Comando não disponível na demonstração. Experimente #menu.";
  }
  setHistory(h=>[...h,{command:value,response}].slice(-8));setInput("");
 };
 return <SectionCard title="Conversa de teste" subtitle="Sem enviar mensagens ou executar ações reais." action={<SmallButton onClick={()=>{setHistory([]);setInput("")}}><RefreshCw size={15}/> Limpar</SmallButton>}>
 <div className="demoConsole"><div className="demoConsoleTop"><span className="exploreBotIcon"><MessageCircle size={21}/></span><div><b>Rayssa</b><small>Simulador local</small></div><span className="exploreTag"><i/> Demo</span></div>
 <div ref={messageRef} className="demoMessages" role="log" aria-label="Histórico da simulação" aria-live="polite"><div className="demoBubble bot"><b>Rayssa</b><p>Olá! Digite um comando para começar.</p></div>{history.map((h,i)=><React.Fragment key={i}><div className="demoBubble user"><p>{h.command}</p></div><div className="demoBubble bot"><b>Rayssa</b><p>{h.response}</p></div></React.Fragment>)}</div>
 <form className="demoCommandForm" onSubmit={e=>{e.preventDefault();run(input)}}><label className="exploreSr" htmlFor="demo-command">Comando de teste</label><input id="demo-command" value={input} maxLength={100} onChange={e=>setInput(e.target.value)} placeholder="#menu" autoComplete="off"/><button type="submit" className="exploreSend" disabled={!input.trim()} aria-label="Executar comando"><Send size={18}/></button></form></div>
 <div className="exploreQuick">{["menu","ping","hora","prefixo","jogos"].map(x=><button key={x} type="button" onClick={()=>run("#"+x)}>#{x}</button>)}</div>
 <button type="button" className="exploreTextLink" onClick={onArcade}>Abrir o Arcade <ArrowRight size={16}/></button>
 </SectionCard>
}
function Catalog({onTry}:{onTry:(value:string)=>void}){
 const [query,setQuery]=useState(""),[category,setCategory]=useState("Todos"),[feedback,setFeedback]=useState("");
 const cats=["Todos","Informações","Jogos","Grupos","Mídia"];
 const rows=commands.filter(c=>(category==="Todos"||c.category===category)&&normalize(c.name+" "+c.description).includes(normalize(query.trim().replace(/^[#!]/,""))));
 return <SectionCard title="Catálogo de recursos" subtitle="Seleção de comandos da Rayssa.">
  <label className="exploreSearch"><Search size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar comando" aria-label="Buscar comando no catálogo"/></label>
  <div className="exploreFilters" aria-label="Categorias de comandos">{cats.map(c=><button type="button" key={c} className={category===c?"active":""} aria-pressed={category===c} onClick={()=>setCategory(c)}>{c}</button>)}</div>
  <div className="exploreResult"><span>{rows.length} {rows.length===1?"comando":"comandos"}</span><span role="status">{feedback}</span></div>
  <div className="exploreCommandRows">{rows.length?rows.map(c=><article key={c.name}><div className="exploreCommandLabel"><Code2 size={18}/></div><div className="exploreCommandInfo"><b>#{c.name}</b><small>{c.category} · {c.description}</small></div><div className="exploreCommandActions">{c.demo&&<SmallButton onClick={()=>onTry("#"+c.name)}>Testar</SmallButton>}<button type="button" className="iconButton" aria-label={"Copiar #"+c.name} onClick={async()=>setFeedback(await copy("#"+c.name)?"Comando copiado.":"Não foi possível copiar.")}><Copy size={15}/></button></div></article>):<p className="exploreEmpty">Nenhum comando encontrado.</p>}</div>
 </SectionCard>
}
function Tools(){
 const [tool,setTool]=useState<"text"|"draw">("text"),[input,setInput]=useState(""),[entries,setEntries]=useState(""),[winner,setWinner]=useState(""),[feedback,setFeedback]=useState("");
 const names=Array.from(new Set(entries.split(/[\n,]+/).map(s=>s.trim()).filter(Boolean))).slice(0,100);
 const words=input.trim()?input.trim().split(/\s+/).length:0;
 return <SectionCard title="Utilitários" subtitle="Tudo é processado no seu navegador.">
 <div className="exploreFilters toolSwitch"><button type="button" className={tool==="text"?"active":""} aria-pressed={tool==="text"} onClick={()=>{setTool("text");setFeedback("")}}><Type size={16}/> Texto</button><button type="button" className={tool==="draw"?"active":""} aria-pressed={tool==="draw"} onClick={()=>{setTool("draw");setFeedback("")}}><Dice5 size={16}/> Sorteador</button></div>
 {tool==="text"?<div className="exploreToolBody"><label className="exploreField">Seu texto<textarea value={input} onChange={e=>{setInput(e.target.value);setFeedback("")}} maxLength={10000} placeholder="Digite ou cole seu texto…"/></label>
 <div className="exploreNumbers"><div><small>Caracteres</small><b>{Array.from(input).length}</b></div><div><small>Palavras</small><b>{words}</b></div><div><small>Linhas</small><b>{input?input.split("\n").length:0}</b></div></div>
 <div className="exploreToolActions"><SmallButton disabled={!input} onClick={()=>setInput(input.toLocaleUpperCase("pt-BR"))}>MAIÚSCULAS</SmallButton><SmallButton disabled={!input} onClick={()=>setInput(input.toLocaleLowerCase("pt-BR"))}>minúsculas</SmallButton><SmallButton disabled={!input} onClick={()=>setInput(input.trim().replace(/[^\S\n]+/g," ").replace(/ *\n */g,"\n"))}>Limpar espaços</SmallButton><SmallButton disabled={!input} onClick={async()=>setFeedback(await copy(input)?"Texto copiado.":"Não foi possível copiar.")}><Copy size={15}/> Copiar</SmallButton><SmallButton disabled={!input} onClick={()=>{setInput("");setFeedback("")}}>Limpar</SmallButton></div></div>:
 <div className="exploreToolBody"><label className="exploreField">Participantes ou opções<textarea value={entries} onChange={e=>{setEntries(e.target.value);setWinner("");setFeedback("")}} maxLength={6000} placeholder={"Uma opção por linha\nou separadas por vírgulas"}/></label><div className="exploreResult"><span>{names.length} opções únicas (máx. 100)</span></div>
 <div className="drawResult" role="status">{winner?<><span>Sorteado</span><strong>{winner}</strong></>:<><Dice5 size={27}/><span>O resultado aparecerá aqui.</span></>}</div><div className="exploreToolActions"><button className="button primary" type="button" disabled={names.length<2} onClick={()=>{setWinner(names[Math.floor(Math.random()*names.length)]);setFeedback("")}}><Dice5 size={17}/> Sortear</button><SmallButton disabled={!winner} onClick={async()=>setFeedback(await copy(winner)?"Resultado copiado.":"Não foi possível copiar.")}><Copy size={15}/> Copiar</SmallButton><SmallButton disabled={!entries} onClick={()=>{setWinner("");setEntries("");setFeedback("")}}>Limpar</SmallButton></div></div>}
 <p className="exploreFeedback" role="status">{feedback}</p>
 </SectionCard>
}
type Cell="X"|"O"|null;
const lines=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const winning=(b:Cell[])=>lines.find(([a,c,d])=>b[a]&&b[a]===b[c]&&b[a]===b[d]);
function botMove(b:Cell[]){const free=b.map((x,i)=>x===null?i:-1).filter(i=>i>=0);for(const side of ["O","X"] as const){for(const i of free){const next=b.slice();next[i]=side;if(winning(next))return i}}return free.includes(4)?4:free.find(i=>[0,2,6,8].includes(i))??free[0]}
function TicTacToe(){
 const [board,setBoard]=useState<Cell[]>(()=>Array(9).fill(null)),[score,setScore]=useState({x:0,o:0,draw:0});
 const won=winning(board),winner=won?board[won[0]]:null,done=!!winner||board.every(Boolean);
 function move(i:number){if(board[i]||done)return;const next=board.slice();next[i]="X";if(!winning(next)&&next.some(x=>x===null)){const j=botMove(next);if(j!==undefined)next[j]="O"}setBoard(next);const win=winning(next);if(win||next.every(Boolean)){const result=win?next[win[0]]:null;setScore(s=>({...s,[result==="X"?"x":result==="O"?"o":"draw"]:s[result==="X"?"x":result==="O"?"o":"draw"]+1}))}}
 return <div className="gameBody"><div className="gameScore"><div><small>Você</small><b>{score.x}</b></div><div><small>Empates</small><b>{score.draw}</b></div><div><small>Rayssa</small><b>{score.o}</b></div></div>
 <div className="gameStatus" role="status">{winner==="X"?"Você venceu!":winner==="O"?"Rayssa venceu!":done?"Empate!":"Sua vez — você é X."}</div>
 <div className="ticBoard" role="group" aria-label="Tabuleiro de jogo da velha">{board.map((x,i)=><button key={i} aria-label={"Casa "+(i+1)+(x?", "+x:", vazia")} type="button" className={(x?"mark"+x:"")+(won?.includes(i)?" gameWin":"")} disabled={!!x||done} onClick={()=>move(i)}>{x||""}</button>)}</div>
 <SmallButton onClick={()=>setBoard(Array(9).fill(null))}><RefreshCw size={16}/> Nova partida</SmallButton></div>
}
const symbols=[{icon:Star,label:"Estrela"},{icon:Moon,label:"Lua"},{icon:Sun,label:"Sol"},{icon:Heart,label:"Coração"},{icon:Zap,label:"Raio"},{icon:Sparkles,label:"Brilho"}];
function makeDeck(){const d=[0,1,2,3,4,5,0,1,2,3,4,5];for(let i=d.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[d[i],d[j]]=[d[j],d[i]]}return d}
function Memory(){
 const [deck,setDeck]=useState(makeDeck),[opened,setOpened]=useState<number[]>([]),[matched,setMatched]=useState<number[]>([]),[moves,setMoves]=useState(0);
 useEffect(()=>{if(opened.length!==2)return;const [a,b]=opened;const same=deck[a]===deck[b];const timer=setTimeout(()=>{if(same)setMatched(m=>[...m,a,b]);setOpened([])},same?250:750);return()=>clearTimeout(timer)},[opened,deck]);
 const select=(i:number)=>{if(opened.length>=2||matched.includes(i)||opened.includes(i))return;if(opened.length===1)setMoves(m=>m+1);setOpened(old=>[...old,i])};
 const reset=()=>{setOpened([]);setMatched([]);setMoves(0);setDeck(makeDeck())};
 return <div className="gameBody"><div className="gameScore"><div><small>Pares</small><b>{matched.length/2}/6</b></div><div><small>Tentativas</small><b>{moves}</b></div></div><div className="gameStatus" role="status">{matched.length===12?"Você encontrou todos os pares!":"Vire duas cartas para encontrar o par."}</div><div className="memoryBoard" role="group" aria-label="Cartas do jogo da memória">{deck.map((n,i)=>{const visible=opened.includes(i)||matched.includes(i),Icon=symbols[n].icon;return <button type="button" key={i} aria-label={"Carta "+(i+1)+(visible?", "+symbols[n].label:", fechada")} disabled={opened.length===2||visible} className={(visible?"revealed":"")+(matched.includes(i)?" matched":"")} onClick={()=>select(i)}>{visible?<Icon size={25}/>:<span className="memoryBack"><Layers size={22}/></span>}</button>})}</div><SmallButton onClick={reset}><RefreshCw size={16}/> Embaralhar</SmallButton></div>
}
function Arcade(){const [game,setGame]=useState<"velha"|"memoria">("velha");return <SectionCard title="Rayssa Arcade" subtitle="Jogos locais, sem conta."><div className="exploreFilters toolSwitch"><button type="button" className={game==="velha"?"active":""} aria-pressed={game==="velha"} onClick={()=>setGame("velha")}>Jogo da velha</button><button type="button" className={game==="memoria"?"active":""} aria-pressed={game==="memoria"} onClick={()=>setGame("memoria")}>Memória</button></div>{game==="velha"?<TicTacToe/>:<Memory/>}</SectionCard>}
export default function Explore({status}:{status:string}){
 const [section,setSection]=useState<Section>(pickInitial),[initial,setInitial]=useState("");
 const label=status==="operational"?"Bot e API online":status==="checking"?"Verificando conexão":status==="bot-offline"?"Bot desconectado":"Conexão não confirmada";
 return <section className="exploreSpace"><header className="exploreHero"><div><span className="exploreEyebrow"><Sparkles size={16}/> Rayssa Studio</span><h1>Explore a Rayssa<span>.</span></h1><p>Experimente comandos, ferramentas e jogos. Sem cadastro.</p></div><span className={"exploreHealth "+(status==="operational"?"good":"")} role="status"><Activity size={16}/>{label}</span></header>
 <nav className="exploreNav" aria-label="Categorias do espaço Explorar">{sections.map(({id,title,description,icon:Icon})=><button key={id} type="button" className={section===id?"active":""} aria-pressed={section===id} onClick={()=>setSection(id)}><span className={"exploreCategoryIcon "+id}><Icon size={22}/></span><span><b>{title}</b><small>{description}</small></span><ChevronRight size={16} className="exploreNavArrow"/></button>)}</nav>
 <div className="exploreWorkspace">{section==="simulator"?<Demo key={initial} initial={initial} onArcade={()=>setSection("arcade")}/>:section==="catalog"?<Catalog onTry={value=>{setInitial(value);setSection("simulator")}}/>:section==="tools"?<Tools/>:<Arcade/>}</div></section>
}
