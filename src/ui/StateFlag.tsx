import type { JSX } from 'preact'

export interface StateFlagProps {
  /** Sigla UF (ex.: AC, SP, RJ) ou id da tribo (ex.: acre, sao_paulo) */
  code?: string
  uf?: string
  width?: number
  height?: number
  title?: string
  className?: string
  style?: JSX.CSSProperties
}

const TRIBE_ID_TO_UF: Record<string, string> = {
  acre: 'AC',
  amapa: 'AP',
  amazonas: 'AM',
  para: 'PA',
  rondonia: 'RO',
  roraima: 'RR',
  tocantins: 'TO',
  alagoas: 'AL',
  bahia: 'BA',
  ceara: 'CE',
  maranhao: 'MA',
  paraiba: 'PB',
  pernambuco: 'PE',
  piaui: 'PI',
  rio_grande_do_norte: 'RN',
  sergipe: 'SE',
  distrito_federal: 'DF',
  goias: 'GO',
  mato_grosso: 'MT',
  mato_grosso_do_sul: 'MS',
  espirito_santo: 'ES',
  minas_gerais: 'MG',
  rio_de_janeiro: 'RJ',
  sao_paulo: 'SP',
  parana: 'PR',
  rio_grande_do_sul: 'RS',
  santa_catarina: 'SC',
}

function starPoints(cx: number, cy: number, rOuter: number, rInner: number): string {
  const pts: string[] = []
  for (let i = 0; i < 10; i += 1) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5
    const r = i % 2 === 0 ? rOuter : rInner
    pts.push(`${(cx + Math.cos(angle) * r).toFixed(2)},${(cy + Math.sin(angle) * r).toFixed(2)}`)
  }
  return pts.join(' ')
}

function renderFlagBody(uf: string) {
  switch (uf) {
    case 'AC':
      return (
        <>
          <polygon points="0,0 60,0 0,40" fill="#f5cf27" />
          <polygon points="60,0 60,40 0,40" fill="#008c3a" />
          <polygon points={starPoints(11, 10, 5.2, 2.1)} fill="#d62828" />
        </>
      )
    case 'AL':
      return (
        <>
          <rect x="0" y="0" width="20" height="40" fill="#d41c24" />
          <rect x="20" y="0" width="20" height="40" fill="#ffffff" />
          <rect x="40" y="0" width="20" height="40" fill="#0056a8" />
          <path d="M24,13 H36 V23 C36,28 30,31 30,31 C30,31 24,28 24,23 Z" fill="#f3c623" stroke="#1e4d2b" stroke-width="1" />
          <rect x="25.5" y="15" width="9" height="4.5" fill="#1e7a34" />
          <rect x="25.5" y="19.5" width="9" height="4.5" fill="#0056a8" />
          <polygon points={starPoints(30, 10, 2.6, 1.1)} fill="#d41c24" />
        </>
      )
    case 'AP':
      return (
        <>
          <rect x="0" y="0" width="60" height="13.5" fill="#0066b3" />
          <rect x="0" y="13.5" width="60" height="13" fill="#00923f" />
          <rect x="0" y="26.5" width="60" height="13.5" fill="#f5cf27" />
          <line x1="0" y1="13.5" x2="60" y2="13.5" stroke="#111111" stroke-width="1.3" />
          <line x1="0" y1="26.5" x2="60" y2="26.5" stroke="#111111" stroke-width="1.3" />
          <polygon points="0,0 24,20 0,40" fill="#ffffff" stroke="#111111" stroke-width="1.3" />
          <polygon points="4,15 11,15 14,20 11,25 4,25 7,20" fill="#00923f" stroke="#111111" stroke-width="0.9" />
        </>
      )
    case 'AM':
      return (
        <>
          <rect x="0" y="0" width="60" height="13.5" fill="#ffffff" />
          <rect x="0" y="13.5" width="60" height="13" fill="#d41c24" />
          <rect x="0" y="26.5" width="60" height="13.5" fill="#ffffff" />
          <rect x="0" y="0" width="27" height="20" fill="#002b7f" />
          <polygon points={starPoints(13.5, 10, 3.6, 1.5)} fill="#ffffff" />
          {[
            [4.5, 4.5], [9.5, 4.5], [17.5, 4.5], [22.5, 4.5],
            [4.5, 15.5], [9.5, 15.5], [17.5, 15.5], [22.5, 15.5],
            [6.5, 10], [20.5, 10],
          ].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="1.05" fill="#ffffff" />
          ))}
        </>
      )
    case 'BA':
      return (
        <>
          <rect x="0" y="0" width="60" height="10" fill="#ffffff" />
          <rect x="0" y="10" width="60" height="10" fill="#d41c24" />
          <rect x="0" y="20" width="60" height="10" fill="#ffffff" />
          <rect x="0" y="30" width="60" height="10" fill="#d41c24" />
          <rect x="0" y="0" width="24" height="20" fill="#003580" />
          <polygon points="12,3.5 20.5,17 3.5,17" fill="#ffffff" />
        </>
      )
    case 'CE':
      return (
        <>
          <rect x="0" y="0" width="60" height="40" fill="#00923f" />
          <polygon points="30,4 54,20 30,36 6,20" fill="#f5cf27" />
          <circle cx="30" cy="20" r="8.5" fill="#ffffff" stroke="#00923f" stroke-width="0.9" />
          <path d="M25.5,14.5 H34.5 V21.5 C34.5,25 30,27 30,27 C30,27 25.5,25 25.5,21.5 Z" fill="#1c7ed6" stroke="#184e2d" stroke-width="0.8" />
          <rect x="26.3" y="20.5" width="7.4" height="3.2" fill="#00923f" />
          <circle cx="30" cy="17.5" r="1.8" fill="#f5cf27" />
        </>
      )
    case 'DF':
      return (
        <>
          <rect x="0" y="0" width="60" height="40" fill="#ffffff" />
          <rect x="20" y="10" width="20" height="20" fill="#00923f" />
          <polygon points="30,12 33,17 31.2,17 31.2,19 28.8,19 28.8,17 27,17" fill="#f5cf27" />
          <polygon points="30,28 33,23 31.2,23 31.2,21 28.8,21 28.8,23 27,23" fill="#f5cf27" />
          <polygon points="22,20 27,17 27,18.8 29,18.8 29,21.2 27,21.2 27,23" fill="#f5cf27" />
          <polygon points="38,20 33,17 33,18.8 31,18.8 31,21.2 33,21.2 33,23" fill="#f5cf27" />
        </>
      )
    case 'ES':
      return (
        <>
          <rect x="0" y="0" width="60" height="13.4" fill="#35a4dc" />
          <rect x="0" y="13.4" width="60" height="13.2" fill="#ffffff" />
          <rect x="0" y="26.6" width="60" height="13.4" fill="#e5749c" />
          <text x="30" y="22" text-anchor="middle" font-size="4.6" font-weight="800" fill="#195296" font-family="sans-serif">
            TRABALHA E CONFIA
          </text>
        </>
      )
    case 'GO':
      return (
        <>
          {[0, 1, 2, 3, 4, 5, 6, 7].map(i => (
            <rect key={i} x="0" y={i * 5} width="60" height="5" fill={i % 2 === 0 ? '#00923f' : '#f5cf27'} />
          ))}
          <rect x="0" y="0" width="26" height="20" fill="#002b7f" />
          <polygon points={starPoints(13, 10, 2.2, 0.9)} fill="#ffffff" />
          <polygon points={starPoints(6, 5.2, 2.0, 0.85)} fill="#ffffff" />
          <polygon points={starPoints(20, 5.2, 2.0, 0.85)} fill="#ffffff" />
          <polygon points={starPoints(6, 14.8, 2.0, 0.85)} fill="#ffffff" />
          <polygon points={starPoints(20, 14.8, 2.0, 0.85)} fill="#ffffff" />
        </>
      )
    case 'MA':
      return (
        <>
          {[
            '#d41c24', '#ffffff', '#111111', '#ffffff', '#d41c24',
            '#ffffff', '#111111', '#ffffff', '#d41c24',
          ].map((c, i) => (
            <rect key={i} x="0" y={i * (40 / 9)} width="60" height={40 / 9 + 0.1} fill={c} />
          ))}
          <rect x="0" y="0" width="22" height="22.2" fill="#002b7f" />
          <polygon points={starPoints(11, 11, 6.2, 2.5)} fill="#ffffff" />
        </>
      )
    case 'MT':
      return (
        <>
          <rect x="0" y="0" width="60" height="40" fill="#003580" />
          <polygon points="30,4 54,20 30,36 6,20" fill="#ffffff" />
          <circle cx="30" cy="20" r="9.2" fill="#00923f" />
          <polygon points={starPoints(30, 20, 6.6, 2.6)} fill="#f5cf27" />
        </>
      )
    case 'MS':
      return (
        <>
          <rect x="0" y="0" width="60" height="40" fill="#2390d6" />
          <polygon points="0,0 44,0 0,32" fill="#00923f" />
          <polygon points="44,0 53,0 0,39 0,32" fill="#ffffff" />
          <polygon points={starPoints(46, 28, 6.4, 2.6)} fill="#f5cf27" />
        </>
      )
    case 'MG':
      return (
        <>
          <rect x="0" y="0" width="60" height="40" fill="#ffffff" />
          <polygon points="30,9.5 42,30 18,30" fill="#d41c24" />
          <text x="30" y="36.2" text-anchor="middle" font-size="4.1" font-weight="700" fill="#d41c24" font-family="serif">
            LIBERTAS QUÆ SERA TAMEN
          </text>
        </>
      )
    case 'PA':
      return (
        <>
          <rect x="0" y="0" width="60" height="40" fill="#d41c24" />
          <polygon points="0,0 11,0 60,33 60,40 49,40 0,7" fill="#ffffff" />
          <polygon points={starPoints(30, 20, 6.4, 2.6)} fill="#0052b4" />
        </>
      )
    case 'PB':
      return (
        <>
          <rect x="0" y="0" width="20" height="40" fill="#111111" />
          <rect x="20" y="0" width="40" height="40" fill="#d41c24" />
          <text x="40" y="24" text-anchor="middle" font-size="11.5" font-weight="900" fill="#ffffff" font-family="sans-serif">
            NEGO
          </text>
        </>
      )
    case 'PR':
      return (
        <>
          <rect x="0" y="0" width="60" height="40" fill="#00923f" />
          <polygon points="0,4 13,0 60,31 60,36 47,40 0,9" fill="#ffffff" />
          <circle cx="30" cy="20" r="8.2" fill="#003580" />
          <path d="M22.2,18.2 Q30,15.5 37.8,21.2" fill="none" stroke="#ffffff" stroke-width="2.1" />
          <circle cx="28" cy="22.5" r="0.9" fill="#ffffff" />
          <circle cx="32" cy="22" r="0.9" fill="#ffffff" />
          <circle cx="30" cy="24.5" r="0.9" fill="#ffffff" />
          <circle cx="30" cy="20.2" r="0.9" fill="#ffffff" />
          <path d="M21,25 Q23,30 29,29.5" fill="none" stroke="#1e7a34" stroke-width="1.3" />
          <path d="M39,25 Q37,30 31,29.5" fill="none" stroke="#1e7a34" stroke-width="1.3" />
        </>
      )
    case 'PE':
      return (
        <>
          <rect x="0" y="0" width="60" height="27.5" fill="#0055a5" />
          <rect x="0" y="27.5" width="60" height="12.5" fill="#ffffff" />
          <path d="M13,27.5 A17,17 0 0,1 47,27.5" fill="none" stroke="#d41c24" stroke-width="2.8" />
          <path d="M15.8,27.5 A14.2,14.2 0 0,1 44.2,27.5" fill="none" stroke="#f5cf27" stroke-width="2.8" />
          <path d="M18.6,27.5 A11.4,11.4 0 0,1 41.4,27.5" fill="none" stroke="#00923f" stroke-width="2.8" />
          <circle cx="30" cy="22.5" r="4.1" fill="#f5cf27" />
          <polygon points={starPoints(30, 6.2, 3.2, 1.3)} fill="#f5cf27" />
          <rect x="28.7" y="29.3" width="2.6" height="9" fill="#d41c24" />
          <rect x="26.2" y="31.5" width="7.6" height="2.4" fill="#d41c24" />
        </>
      )
    case 'PI':
      return (
        <>
          {Array.from({ length: 13 }).map((_, i) => (
            <rect key={i} x="0" y={i * (40 / 13)} width="60" height={40 / 13 + 0.15} fill={i % 2 === 0 ? '#00923f' : '#f5cf27'} />
          ))}
          <rect x="0" y="0" width="22" height="18.5" fill="#002b7f" />
          <polygon points={starPoints(11, 9.2, 5.2, 2.1)} fill="#ffffff" />
        </>
      )
    case 'RJ':
      return (
        <>
          <rect x="0" y="0" width="30" height="20" fill="#ffffff" />
          <rect x="30" y="0" width="30" height="20" fill="#6ab5e8" />
          <rect x="0" y="20" width="30" height="20" fill="#6ab5e8" />
          <rect x="30" y="20" width="30" height="20" fill="#ffffff" />
          <ellipse cx="30" cy="20" rx="6.5" ry="7.8" fill="#0055a5" stroke="#d9a520" stroke-width="1.3" />
          <polygon points="26,22 30,15.5 34,22" fill="#2e8b57" />
          <circle cx="30" cy="14" r="1.4" fill="#f5cf27" />
        </>
      )
    case 'RN':
      return (
        <>
          <rect x="0" y="0" width="60" height="20" fill="#00923f" />
          <rect x="0" y="20" width="60" height="20" fill="#ffffff" />
          <path d="M23,12 H37 V22.5 C37,27.5 30,30.5 30,30.5 C30,30.5 23,27.5 23,22.5 Z" fill="#f5cf27" stroke="#0055a5" stroke-width="1.1" />
          <rect x="25" y="14.5" width="10" height="5.5" fill="#35a4dc" />
          <rect x="25" y="20" width="10" height="4" fill="#00923f" />
          <polygon points={starPoints(30, 9.8, 2.3, 1)} fill="#f5cf27" />
        </>
      )
    case 'RS':
      return (
        <>
          <rect x="0" y="0" width="60" height="40" fill="#d41c24" />
          <polygon points="0,0 38,0 0,28" fill="#00923f" />
          <polygon points="60,40 22,40 60,12" fill="#f5cf27" />
          <ellipse cx="30" cy="20" rx="6.8" ry="8.4" fill="#ffffff" stroke="#8a621c" stroke-width="0.9" />
          <rect x="27" y="16" width="6" height="8" rx="1" fill="#00923f" />
          <polygon points="27,16 33,16 30,20" fill="#d41c24" />
        </>
      )
    case 'RO':
      return (
        <>
          <rect x="0" y="0" width="60" height="20" fill="#0047ab" />
          <rect x="0" y="20" width="60" height="20" fill="#00923f" />
          <polygon points="0,40 30,20 60,40" fill="#f5cf27" />
          <polygon points="0,20 30,20 0,40" fill="#00923f" />
          <polygon points="60,20 30,20 60,40" fill="#00923f" />
          <polygon points={starPoints(30, 19.5, 8.2, 3.3)} fill="#ffffff" />
        </>
      )
    case 'RR':
      return (
        <>
          <rect x="0" y="0" width="60" height="40" fill="#ffffff" />
          <polygon points="0,0 41,0 0,29" fill="#2196f3" />
          <polygon points="60,40 19,40 60,11" fill="#00923f" />
          <rect x="0" y="31" width="60" height="2.6" fill="#d41c24" />
          <polygon points={starPoints(30, 19.5, 6.8, 2.7)} fill="#f5cf27" />
        </>
      )
    case 'SC':
      return (
        <>
          <rect x="0" y="0" width="60" height="13.4" fill="#d41c24" />
          <rect x="0" y="13.4" width="60" height="13.2" fill="#ffffff" />
          <rect x="0" y="26.6" width="60" height="13.4" fill="#d41c24" />
          <polygon points="30,6.5 46,20 30,33.5 14,20" fill="#00923f" />
          <circle cx="30" cy="20" r="4.8" fill="#f5cf27" stroke="#ffffff" stroke-width="0.9" />
          <polygon points={starPoints(30, 20, 3.2, 1.3)} fill="#ffffff" />
        </>
      )
    case 'SP':
      return (
        <>
          {Array.from({ length: 13 }).map((_, i) => (
            <rect key={i} x="0" y={i * (40 / 13)} width="60" height={40 / 13 + 0.15} fill={i % 2 === 0 ? '#111111' : '#ffffff'} />
          ))}
          <rect x="0" y="0" width="24" height="18.5" fill="#d41c24" />
          <circle cx="12" cy="9.2" r="6" fill="#ffffff" />
          <polygon points="10.5,5.5 14.8,7.2 15.2,10.5 12.2,13.6 10.6,11.6 8.8,9" fill="#0047ab" />
          <polygon points={starPoints(3.5, 3.2, 1.7, 0.7)} fill="#f5cf27" />
          <polygon points={starPoints(20.5, 3.2, 1.7, 0.7)} fill="#f5cf27" />
          <polygon points={starPoints(3.5, 15.2, 1.7, 0.7)} fill="#f5cf27" />
          <polygon points={starPoints(20.5, 15.2, 1.7, 0.7)} fill="#f5cf27" />
        </>
      )
    case 'SE':
      return (
        <>
          <rect x="0" y="0" width="60" height="10" fill="#00923f" />
          <rect x="0" y="10" width="60" height="10" fill="#f5cf27" />
          <rect x="0" y="20" width="60" height="10" fill="#00923f" />
          <rect x="0" y="30" width="60" height="10" fill="#f5cf27" />
          <rect x="0" y="0" width="24" height="20" fill="#002b7f" />
          <polygon points={starPoints(12, 10, 3.8, 1.5)} fill="#ffffff" />
          <polygon points={starPoints(5, 4.5, 2.0, 0.8)} fill="#ffffff" />
          <polygon points={starPoints(19, 4.5, 2.0, 0.8)} fill="#ffffff" />
          <polygon points={starPoints(5, 15.5, 2.0, 0.8)} fill="#ffffff" />
          <polygon points={starPoints(19, 15.5, 2.0, 0.8)} fill="#ffffff" />
        </>
      )
    case 'TO':
      return (
        <>
          <rect x="0" y="0" width="60" height="40" fill="#ffffff" />
          <polygon points="0,0 41,0 0,29" fill="#0066b3" />
          <polygon points="60,40 19,40 60,11" fill="#f5cf27" />
          <circle cx="30" cy="20" r="4.6" fill="#f5cf27" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map(deg => {
            const rad = (deg * Math.PI) / 180
            const x1 = 30 + Math.cos(rad) * 5.2
            const y1 = 20 + Math.sin(rad) * 5.2
            const x2 = 30 + Math.cos(rad) * 9.2
            const y2 = 20 + Math.sin(rad) * 9.2
            return <line key={deg} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#f5cf27" stroke-width="1.6" stroke-linecap="round" />
          })}
        </>
      )
    default:
      // Bandeira do Brasil como fallback
      return (
        <>
          <rect x="0" y="0" width="60" height="40" fill="#00923f" />
          <polygon points="30,4 54,20 30,36 6,20" fill="#f5cf27" />
          <circle cx="30" cy="20" r="8" fill="#002b7f" />
        </>
      )
  }
}

export function resolveStateUf(codeOrTribeId: string): string {
  const upper = codeOrTribeId.trim().toUpperCase()
  if (upper.length === 2) return upper
  return TRIBE_ID_TO_UF[codeOrTribeId.trim().toLowerCase()] ?? upper
}

export function StateFlag({ code, uf: ufProp, width = 34, height = 23, title, className, style }: StateFlagProps) {
  const uf = resolveStateUf(code ?? ufProp ?? 'BR')
  return (
    <svg
      viewBox="0 0 60 40"
      width={width}
      height={height}
      role="img"
      aria-label={title ?? `Bandeira de ${uf}`}
      class={className}
      style={{
        display: 'inline-block',
        verticalAlign: 'middle',
        borderRadius: 3,
        border: '1px solid rgba(244, 233, 210, 0.3)',
        boxShadow: '0 2px 5px rgba(14, 8, 4, 0.48)',
        flexShrink: 0,
        ...style,
      }}
    >
      <title>{title ?? `Bandeira de ${uf}`}</title>
      {renderFlagBody(uf)}
    </svg>
  )
}
