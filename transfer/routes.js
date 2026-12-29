// Only use private IPv4 hints from an already paired desktop. Never substitute
// a host or port supplied outside this transfer's ICE description.
export function privateAddresses(values){
  if(!Array.isArray(values)) return [];
  return [...new Set(values.filter(ip=>{
    if(typeof ip!=='string' || !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip)) return false;
    const octets=ip.split('.').map(Number);
    if(octets.some(n=>n>255) || octets.join('.')!==ip) return false;
    const [a,b]=octets;
    return a===10 || (a===172 && b>=16 && b<=31) || (a===192 && b===168) || (a===100 && b>=64 && b<=127);
  }))].slice(0,4);
}

// Keep the original host candidates and DTLS fingerprint. For masked UDP
// hosts, offer the same port on the verified LAN address or paired NICs too.
export function lanDescription(desc,observed,paired) {
  const ips=observed ? [observed] : privateAddresses(paired);
  if(!ips.length) return desc;
  const lines=desc.sdp.split(/\r?\n/);
  const ports=new Set();
  const result=[];
  for(const line of lines){
    const fields=line.split(' ');
    if(line.startsWith('a=candidate:') && fields[2]?.toLowerCase()==='udp' &&
       (fields[4]?.endsWith('.local') || observed) && fields[6]==='typ' && fields[7]==='host' &&
       Number(fields[5])>=1024 && Number(fields[5])<=65535 && !ports.has(fields[5]) && ports.size<8){
      ports.add(fields[5]);
      for(const ip of ips){
        fields[4]=ip;
        result.push(fields.join(' '));
      }
    }
    result.push(line);
  }
  return ports.size ? {type:desc.type,sdp:result.join('\r\n')} : desc;
}
