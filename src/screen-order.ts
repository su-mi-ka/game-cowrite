export function screenOrder<T extends {file:string;locator:{start:number};screen:{order:number|null}}>(slots:T[]):T[]{
 return [...slots].sort((a,b)=>(a.screen.order??Infinity)-(b.screen.order??Infinity)||a.file.localeCompare(b.file)||a.locator.start-b.locator.start);
}
