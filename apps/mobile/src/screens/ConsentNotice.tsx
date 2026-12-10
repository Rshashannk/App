import { Body, Button, Title } from '../ui';
import { t } from '../strings';

/**
 * The plain-language privacy notice, shown before anyone creates or joins a family. Each person
 * agrees on their own phone (a parent on theirs); the server refuses to proceed without it.
 */
export function ConsentNotice({ agreed, onToggle }: { agreed: boolean; onToggle: () => void }) {
  return (
    <>
      <Title>{t.consentTitle}</Title>
      {t.consentPoints.map((point) => (
        <Body key={point}>{`• ${point}`}</Body>
      ))}
      <Button
        testID="consentAgree"
        label={agreed ? t.consentAgreed : t.consentAgree}
        onPress={onToggle}
        kind={agreed ? 'primary' : 'secondary'}
      />
    </>
  );
}
