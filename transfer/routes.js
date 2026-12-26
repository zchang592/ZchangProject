// A signed LAN peer has already reached us over UDP. For its masked host
// candidates also try the observed source address, keeping WebRTC's original
// addresses and DTLS fingerprints. Online pairing never supplies a LAN address.
export function lanDescription(desc,ip) {
  if(!ip || !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip)) return desc;
  const lines=desc.sdp.split(/\r?\n/);
  const ports=new Set();
  const result=[];
  for(const line of lines){
    const fields=line.split(' ');
    if(line.startsWith('a=candidate:') && fields[2]?.toLowerCase()==='udp' &&
       fields[4]?.endsWith('.local') && fields[6]==='typ' && fields[7]==='host' &&
       Number(fields[5])>=1024 && Number(fields[5])<=65535 && !ports.has(fields[5]) && ports.size<8){
      ports.add(fields[5]);
      fields[4]=ip;
      result.push(fields.join(' '));
    }
    result.push(line);
  }
  return ports.size ? {type:desc.type,sdp:result.join('\r\n')} : desc;
}
