// Presentation only: retain every original warning, grouped beside its field.
export function indicatorWarningFields(warnings:string[]){
 const fields:{name:string[];result:string[];unit:string[];reference:string[]}={name:[],result:[],unit:[],reference:[]};
 for(const warning of warnings){
  if(/单位/.test(warning))fields.unit.push(warning);
  else if(/名称|κ|λ|字符/.test(warning))fields.name.push(warning);
  else if(/参考|区间/.test(warning))fields.reference.push(warning);
  else fields.result.push(warning);
 }
 return fields;
}
