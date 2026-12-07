// Exact aliases only. Unknown indicators are retained without forced matching.
const aliases:Record<string,string>={'ALB':'白蛋白','Albumin':'白蛋白','血清白蛋白':'白蛋白','白蛋白':'白蛋白','IgG':'免疫球蛋白G','免疫球蛋白G':'免疫球蛋白G','PLT':'血小板计数','血小板':'血小板计数','血小板计数':'血小板计数'};
export function standardizeName(raw:string){const name=raw.normalize('NFKC').replace(/^[★☆■□●*]+/,'').replace(/\([^()]*\)/g,'').trim();return aliases[name];}
