// Data da última cópia de segurança, por palavras. Funções puras (sem DOM, sem rede, sem
// estado, sem imports). Testadas diretamente pelo scripts/validate.js.

// Mais de 7 dias sem cópia dá aviso; uma cópia automática por semana não.
const DIAS_SEM_AVISO = 7;

// `ultima` é a data ISO que o servidor devolve, ou null se não houver nenhuma cópia.
export function descreverCopia(ultima, agora = new Date()) {
  if (!ultima) return { recente: false, texto: 'Ainda não há nenhuma cópia' };
  const d = new Date(ultima), dois = n => String(n).padStart(2, '0');
  const dia = x => Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()) / 864e5;   // dia do calendário, na hora de cá
  const dias = Math.max(0, dia(agora) - dia(d));
  const quando = dias === 0 ? 'Hoje' : dias === 1 ? 'Ontem' : `Há ${dias} dias`;
  return {
    recente: dias <= DIAS_SEM_AVISO,
    texto: `${quando}, ${dois(d.getDate())}/${dois(d.getMonth() + 1)}/${d.getFullYear()}, às ${dois(d.getHours())}:${dois(d.getMinutes())}`,
  };
}
