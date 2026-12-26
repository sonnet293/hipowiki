// js/jobs.js — 직업 목록 틀에 기본으로 나오는 직업 (나무위키 "마피아42 직업 목록" 틀에서 옮김)
//   doc: 나무위키 문서 제목(#문단 가능)   img: 카드 그림 (없으면 실루엣)
//   classic: 클래식 표식   two: 2인 배정(²)   gold: 금색 테두리   team: 카드 색 (안 적으면 그 칸의 팀)
// 그림의 저작권은 게임 제작사에 있습니다.

const NAMU = 'https://namu.wiki/w/';

/** 나무위키 문서 제목 → 주소 */
export const namuHref = (doc) => {
  const [title, hash] = doc.split('#');
  return NAMU + title.split('/').map(encodeURIComponent).join('/') + (hash ? '#' + encodeURIComponent(hash) : '');
};

export const JOB_SECTIONS = [
  {
    team: '중요직업',
    jobs: [
      { name: '마피아', doc: '마피아(마피아42)', img: 'img/job-mafia.webp', classic: true, team: '마피아팀', gold: true },
      { name: '경찰', doc: '경찰(마피아42)', img: 'img/job-police.webp', classic: true, team: '시민팀', gold: true },
      { name: '자경단원', doc: '자경단원(마피아42)', img: 'img/job-vigilante.webp', team: '시민팀', gold: true },
      { name: '요원', doc: '요원(마피아42)', img: 'img/job-agent.webp', team: '시민팀', gold: true },
      { name: '형사', doc: '형사(마피아42)', img: 'img/job-detective.webp', team: '시민팀', gold: true },
      { name: '의사', doc: '의사(마피아42)', img: 'img/job-doctor.webp', classic: true, team: '시민팀', gold: true },
    ],
  },
  {
    team: '마피아팀', doc: '마피아42/직업/마피아 팀',
    jobs: [
      { name: '스파이', doc: '스파이(마피아42)', img: 'img/job-spy.webp', classic: true },
      { name: '짐승인간', doc: '짐승인간', img: 'img/job-beastman.webp', classic: true },
      { name: '마담', doc: '마담(마피아42)', img: 'img/job-madam.webp', classic: true },
      { name: '도둑', doc: '도둑(마피아42)', img: 'img/job-thief.webp', classic: true },
      { name: '마녀', doc: '마녀(마피아42)', img: 'img/job-witch.webp' },
      { name: '과학자', doc: '과학자(마피아42)', img: 'img/job-scientist.webp' },
      { name: '사기꾼', doc: '사기꾼(마피아42)', img: 'img/job-swindler.webp' },
      { name: '청부업자', doc: '청부업자(마피아42)', img: 'img/job-hitman.webp' },
      { name: '대부', doc: '대부(마피아42)', img: 'img/job-godfather.webp' },
      { name: '악인', last: true, doc: '악인(마피아42)', img: 'img/job-villain.webp' },
    ],
  },
  {
    team: '시민팀', doc: '마피아42/직업/시민 팀',
    jobs: [
      { name: '군인', doc: '군인(마피아42)', img: 'img/job-soldier.webp', classic: true },
      { name: '정치인', doc: '정치인(마피아42)', img: 'img/job-politician.webp', classic: true },
      { name: '영매', doc: '영매(마피아42)', img: 'img/job-medium.webp', classic: true },
      { name: '연인', doc: '연인(마피아42)', img: 'img/job-lover.webp', classic: true, two: true },
      { name: '건달', doc: '건달(마피아42)', img: 'img/job-gangster.webp', classic: true },
      { name: '기자', doc: '기자(마피아42)', img: 'img/job-reporter.webp', classic: true },
      { name: '사립탐정', doc: '사립탐정(마피아42)', img: 'img/job-private-eye.webp', classic: true },
      { name: '도굴꾼', doc: '도굴꾼(마피아42)', img: 'img/job-graverobber.webp', classic: true },
      { name: '테러리스트', doc: '테러리스트(마피아42)', img: 'img/job-terrorist.webp', classic: true },
      { name: '성직자', doc: '성직자(마피아42)', img: 'img/job-priest.webp', classic: true },
      { name: '예언자', doc: '예언자(마피아42)', img: 'img/job-prophet.webp' },
      { name: '판사', doc: '판사(마피아42)', img: 'img/job-judge.webp' },
      { name: '간호사', doc: '간호사(마피아42)', img: 'img/job-nurse.webp' },
      { name: '마술사', doc: '마술사(마피아42)', img: 'img/job-magician.webp' },
      { name: '해커', doc: '해커(마피아42)', img: 'img/job-hacker.webp' },
      { name: '심리학자', doc: '심리학자(마피아42)', img: 'img/job-psychologist.webp' },
      { name: '용병', doc: '용병(마피아42)', img: 'img/job-mercenary.webp' },
      { name: '공무원', doc: '공무원(마피아42)', img: 'img/job-official.webp' },
      { name: '비밀결사', doc: '비밀결사(마피아42)', img: 'img/job-secret-society.webp', two: true },
      { name: '파파라치', doc: '파파라치(마피아42)', img: 'img/job-paparazzi.webp' },
      { name: '최면술사', doc: '최면술사(마피아42)', img: 'img/job-hypnotist.webp' },
      { name: '점쟁이', doc: '점쟁이(마피아42)', img: 'img/job-fortune-teller.webp' },
      { name: '속기사', doc: '속기사(마피아42)', img: '' },
      { name: '시민', last: true, doc: '시민(마피아42)', img: 'img/job-citizen.webp' },
    ],
  },
  {
    team: '교주팀', doc: '마피아42/직업/교주 팀',
    jobs: [
      { name: '교주', doc: '교주(마피아42)', img: 'img/job-cult-leader.webp', gold: true },
      { name: '광신도', doc: '광신도(마피아42)', img: 'img/job-fanatic.webp' },
    ],
  },
];

// 맨 아래 "기타" 줄: 그림 없이 이름만
export const JOB_ETC = {
  team: '기타', doc: '마피아42/직업#기타',
  jobs: [
    { name: '물음표', doc: '물음표(마피아42)' },
    { name: '개구리', doc: '개구리(마피아42)' },
    { name: '화가', doc: '마피아42/직업/시민 팀#화가' },
    { name: '마피아', doc: '마피아42/직업/마피아 팀#마피아(화가 마피아 모드)' },
    { name: '백만장자', doc: '마피아42/직업/시민 팀#백만장자' },
  ],
};
