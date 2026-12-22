import { useEffect, useMemo, useState } from 'react';
import Icon from './Icon';

/** 저장 화면. 공유 창은 버튼을 직접 누른 순간에만 열 수 있어 따로 한 번 더 누른다 */
export default function SaveSheet({ files, onClose }: { files: File[]; onClose: () => void }) {
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  const [msg, setMsg] = useState('');
  const can = typeof navigator.canShare === 'function' && navigator.canShare({ files });
  const many = files.length > 1;
  const share = async () => {
    try { await navigator.share({ files }); } catch (e) { if ((e as Error).name !== 'AbortError') setMsg('공유를 열 수 없습니다. 사진을 길게 눌러 저장하세요'); }
  };
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        {many ? <div className="sheet-grid">{urls.map((u) => <img key={u} src={u} alt="저장할 사진" />)}</div> : <img src={urls[0]} alt="저장할 사진" />}
        <p className="sheet-note">{msg || (can ? `아래 버튼을 누른 뒤 "${many ? `이미지 ${files.length}장 저장` : '이미지 저장'}"을 선택하세요` : '사진을 길게 눌러 저장할 수도 있습니다')}</p>
        {can ? <button className="pill accent" onClick={share}><Icon name="share" size={20} />사진 앱에 저장</button>
          : urls.map((u, i) => (i === 0 || many) && <a key={u} className="pill accent" href={u} download={files[i].name}><Icon name="download" size={20} />다운로드{many ? ` ${i + 1}` : ''}</a>)}
        <button className="pill ghost" onClick={onClose}>닫기</button>
      </div>
    </div>
  );
}
