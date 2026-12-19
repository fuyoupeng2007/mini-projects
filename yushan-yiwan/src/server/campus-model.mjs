export const campusHallIds = new Set([
  'east-garden', 'yunyuan', 'student-1', 'student-2', 'east-staff', 'east-3', 'east-1',
  'zijing', 'jixian', 'jijin', 'yuyuan', 'baijing', 'west-1', 'west-2', 'baihui', 'baisheng',
]);

export function imageType(bytes) {
  if (bytes.length >= 5 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255
      && bytes.at(-2) === 255 && bytes.at(-1) === 217) {
    return 'image/jpeg';
  }
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
    return 'image/png';
  }
  if (/^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) return 'image/gif';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
}
