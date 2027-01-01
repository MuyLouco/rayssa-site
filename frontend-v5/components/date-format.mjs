/**
 * API timestamps can arrive as Unix seconds, milliseconds, numeric strings or ISO.
 * The site only stores contemporary positive dates; 0 and missing values are unknown.
 * @param {unknown} value
 * @returns {number|null}
 */
export function normalizeTimestamp(value) {
  let ms;
  if (typeof value === "number" || (typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim()))) {
    const numeric=Number(value);
    if (!Number.isFinite(numeric)||numeric<=0) return null;
    ms=numeric<100_000_000_000?numeric*1000:numeric;
  } else if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}(?:[Tt ]\d{2}:\d{2})/.test(value.trim())) {
    ms=Date.parse(value.trim());
  } else {
    return null;
  }
  // A Rayssa não possui movimentações anteriores ao ano 2000. Não inventar 1970
  // (timestamp truncado, 0, formato incorreto) nem substituir por data de hoje.
  return Number.isFinite(ms)&&ms>=Date.UTC(2000,0,1)&&Number.isFinite(new Date(ms).getTime())?ms:null;
}

/** @param {unknown} value */
export function date(value) {
  if (typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year,month,day]=value.split("-").map(Number);
    const check=new Date(Date.UTC(year,month-1,day));
    return year>=2000&&check.getUTCFullYear()===year&&check.getUTCMonth()===month-1&&check.getUTCDate()===day?value.split("-").reverse().join("/"):"—";
  }
  const ms=normalizeTimestamp(value);
  return ms===null?"—":new Date(ms).toLocaleDateString("pt-BR",{day:"2-digit",month:"2-digit",year:"numeric"});
}
