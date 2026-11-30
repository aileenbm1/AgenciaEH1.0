/** Foto de perfil de la cuenta o, si no tiene, la inicial del nombre. */
export default function UserAvatar({ name, photoUrl, className = 'adm-av', children }: { name: string; photoUrl?: string | null; className?: string; children?: React.ReactNode }) {
  return <span className={`${className}${photoUrl ? ' has-photo' : ''}`}>
    {photoUrl ? <img src={photoUrl} alt="" /> : (name.trim().charAt(0) || '?').toUpperCase()}
    {children}
  </span>;
}
