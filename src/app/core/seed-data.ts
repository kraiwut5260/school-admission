export function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const BOYS: [string, string][] = [
  ['ธนกร', 'Thanakorn'], ['ภูมิพัฒน์', 'Phumiphat'], ['ณัฐวุฒิ', 'Nattawut'], ['กิตติพัฒน์', 'Kittiphat'],
  ['ปัณณวัฒน์', 'Pannawat'], ['ธีรภัทร', 'Theeraphat'], ['วรเมธ', 'Woramet'], ['ภาคิน', 'Phakin'],
  ['ศุภกร', 'Suppakorn'], ['พีรพัฒน์', 'Peerapat'], ['ชยพล', 'Chayapol'], ['อชิตะ', 'Achita'],
  ['กันตภณ', 'Kantaphon'], ['ปวริศ', 'Pawaris'], ['นภัสกร', 'Napatsakorn'], ['ธนภัทร', 'Thanaphat'],
];
export const GIRLS: [string, string][] = [
  ['ณัฐธิดา', 'Natthida'], ['พิมพ์ชนก', 'Pimchanok'], ['ชนัญชิดา', 'Chananchida'], ['ปุณยวีร์', 'Punyawee'],
  ['กัญญาณัฐ', 'Kanyanat'], ['ธัญชนก', 'Thanchanok'], ['วริศรา', 'Warisara'], ['ภัทรธิดา', 'Phattharathida'],
  ['อริสา', 'Arisa'], ['ศิริกานต์', 'Sirikan'], ['มณีรัตน์', 'Maneerat'], ['ปภาวรินท์', 'Papawarin'],
  ['ชญานิศ', 'Chayanit'], ['กมลชนก', 'Kamonchanok'], ['พรนภัส', 'Pornnaphat'], ['สุพิชญา', 'Supitchaya'],
];
export const SURNAMES: [string, string][] = [
  ['ศรีสุข', 'Srisuk'], ['วงศ์ใหญ่', 'Wongyai'], ['ทองดี', 'Thongdee'], ['แสงอรุณ', 'Saengarun'],
  ['บุญมา', 'Boonma'], ['จันทร์เพ็ญ', 'Chanphen'], ['สุขสวัสดิ์', 'Suksawat'], ['พรหมวงศ์', 'Promwong'],
  ['รุ่งเรือง', 'Rungrueang'], ['มั่นคง', 'Mankhong'], ['เจริญผล', 'Charoenphon'], ['ชัยมงคล', 'Chaimongkol'],
  ['อินทร์แก้ว', 'Inkaew'], ['ศักดิ์ดี', 'Sakdee'], ['กิตติคุณ', 'Kittikun'], ['วัฒนกุล', 'Wattanakul'],
  ['ปัญญาดี', 'Panyadee'], ['ทรัพย์มาก', 'Sapmak'],
];
export const FATHERS = ['สมชาย', 'วิชัย', 'ประเสริฐ', 'สุรชัย', 'อนุชา', 'ธนากร', 'เกรียงไกร', 'พงศกร'];
export const MOTHERS = ['สมศรี', 'มาลี', 'วันดี', 'สุภาพร', 'อรุณี', 'กาญจนา', 'จิราพร', 'นันทนา'];
export const OCCUPATIONS = ['รับราชการ', 'ธุรกิจส่วนตัว', 'พนักงานบริษัท', 'เกษตรกร', 'ค้าขาย', 'แพทย์', 'วิศวกร', 'ครู', 'รับจ้างทั่วไป'];
export const COMPANIES = [
  'บริษัท สยามเทค จำกัด',
  'โรงพยาบาลประจำจังหวัด',
  'สำนักงานเขตพื้นที่การศึกษา',
  'ร้านค้าส่วนตัว',
  'ธนาคารกรุงไทย',
  'บริษัท ปตท. จำกัด (มหาชน)',
];
export const SCHOOLS = [
  'โรงเรียนอนุบาลบ้านสวน',
  'โรงเรียนวัดใหม่',
  'โรงเรียนเทศบาล 1',
  'โรงเรียนบ้านหนองใหญ่',
  'โรงเรียนสาธิตประถม',
  'โรงเรียนเมืองใหม่วิทยา',
  'โรงเรียนประชาบำรุง',
  'โรงเรียนเซนต์แมรี่',
];

export function citizenId(rand: () => number): string {
  let base = String(1 + Math.floor(rand() * 8));
  for (let i = 0; i < 11; i++) base += Math.floor(rand() * 10);
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(base[i]) * (13 - i);
  return base + ((11 - (sum % 11)) % 10);
}
