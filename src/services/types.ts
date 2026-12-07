export interface Box {x:number;y:number;width:number;height:number}
export interface TextBlock {id:string;text:string;confidence:number|null;pageIndex:number;bbox:Box}
export interface OcrEngine {init():Promise<void>;recognize(image:HTMLCanvasElement,pageIndex:number):Promise<TextBlock[]>;dispose():Promise<void>}
export type Flag='normal'|'high'|'low'|'abnormal'|'unknown';
export interface UnitMapping {rawUnit:string;status:'missing'|'known'|'alias'|'suspected-ocr'|'unknown'|'manual'|'retained';standardUnit?:string;code?:string;candidates:string[];confirmedAt?:string}
export interface Indicator {
 id:string;reportId:string;originalName:string;specimenType?:string;measurementMethod?:string;standardName?:string;abbreviation?:string;
 rawValue:string;numericValue?:number;comparator?:string;qualitativeSymbol?:'+'|'-'|'±';resultType:'numeric'|'qualitative'|'text'|'unknown';
 rawUnit:string;standardUnit?:string;unitCode?:string;unitMapping?:UnitMapping;rawReferenceRange:string;referenceMin?:number;referenceMax?:number;rawFlag:string;
 abnormalStatus:Flag;calculatedStatus?:Flag;confidence:number|null;reviewedAt?:string;reviewedSnapshot?:string;reviewStatus:'pending'|'confirmed'|'corrected';
 source:{pageIndex:number;textBlockIds:string[];bbox:Box};warnings:string[];
}
export interface MedicalReport {id:string;fileId:string;hospital:string;reportName:string;reportNumber?:string;examinationDate?:string;dateSource?:{pageIndex:number;textBlockIds:string[];method:'primary'|'footer-refinement'|'manual'};sampleTime?:string;reportTime?:string;printTime?:string;pageIndexes:number[];parserId:string;parserVersion:string;indicators:Indicator[];warnings:string[];expectedCount?:number;reviewedAt?:string;reviewedSnapshot?:string}
export interface ParsedPage {pageIndex:number;width:number;height:number;method:'text'|'ocr';blocks:TextBlock[];refinementBlocks?:TextBlock[];ocrMs:number;parseMs:number;regions:Box[]}
export interface FileRecord {id:string;fileName:string;fileHash:string;fileSize:number;ocrModel?:string;pageCount:number;importedAt:string;status:'pending'|'processing'|'success'|'partial'|'failed'|'cancelled';pages:ParsedPage[];reports:MedicalReport[];warnings:string[];elapsedMs:number;blob?:Blob;edits:{at:string;indicatorId:string;before:Indicator;after:Indicator}[]}
