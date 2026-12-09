import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function ComoFunciona() {
  return <section id="como-funciona" className="q-how" aria-labelledby="como-title"><div className="q-wrap q-howgrid">
    <div><p className="q-kicker"><span aria-hidden="true" /> Inscrição pelo assistente</p><h2 id="como-title">Como se<br/><em>inscrever.</em></h2><Link className="q-btn" to="/pre-inscricao/escolher">Iniciar conversa <ArrowRight size={18} aria-hidden="true" /></Link></div>
    <ol className="q-steps">
      <li><h3>Confirme seu vínculo com Vitória</h3><p>Quem mora na cidade ou trabalha nela pode se inscrever. Basta ter um desses vínculos.</p></li>
      <li><h3>Escolha a turma</h3><p>Consulte os horários, o local e as vagas antes de selecionar um curso com inscrições abertas.</p></li>
      <li><h3>Revise e confirme</h3><p>Confira seus dados na conversa. Ao concluir a inscrição, guarde o protocolo apresentado.</p></li>
    </ol>
  </div></section>;
}
