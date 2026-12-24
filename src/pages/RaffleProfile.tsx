import { useTranslation } from 'react-i18next';
import { RaffleProfileForm } from '@/components/raffles/RaffleProfileForm';

/** Анкета участника отдельно от розыгрыша: правка и удаление с отзывом согласия. */
export default function RaffleProfile() {
  const { t } = useTranslation();
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-dark-50 sm:text-3xl">{t('raffle.profile.title')}</h1>
      <section className="bento-card">
        <RaffleProfileForm />
      </section>
    </div>
  );
}
