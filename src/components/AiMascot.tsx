const poses = {
  research: new URL('../assets/ai-mascot-research.svg', import.meta.url).href,
  think: new URL('../assets/ai-mascot-think.svg', import.meta.url).href,
  write: new URL('../assets/ai-mascot-write.svg', import.meta.url).href,
  answer: new URL('../assets/ai-mascot-answer.svg', import.meta.url).href,
}

/** Chọn theo công việc của bước, không theo nội dung suy luận đang chạy. */
export function mascotPose(label: string): keyof typeof poses {
  const text = label.toLocaleLowerCase('vi')
  if (/đọc|tìm|nghiên cứu|tra cứu|xem/.test(text)) return 'research'
  if (/suy nghĩ|suy luận|phân tích|kiểm tra|rà soát/.test(text)) return 'think'
  if (/trả lời/.test(text)) return 'answer'
  if (/viết|soạn|slide|vẽ|đưa vào|chèn|dàn ý|bố cục|hoàn thiện|ghi chú|cập nhật|chuẩn bị thay đổi/.test(text)) return 'write'
  return 'think'
}

export function AiMascot({ label, className }: { label: string; className?: string }) {
  const pose = mascotPose(label)
  return <img key={pose} src={poses[pose]} className={className} alt="" aria-hidden="true" width={48} height={48} />
}
