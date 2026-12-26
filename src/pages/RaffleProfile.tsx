import { useTranslation } from 'react-i18next';
import { RaffleProfileForm } from '@/components/raffles/RaffleProfileForm';

/** Анкета участника отдельно от розыгрыша: правка и удаление с отзывом согласия. */
export default function RaffleProfile() {
  const { t } = useTranslation();
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold tracking-[-0.02em] text-dark-50 sm:text-3xl">
        {t('raffle.profile.title')}
      </h1>
      <section className="bc-card rounded-3xl border p-5 sm:p-6">
        <RaffleProfileForm />
      </section>
    </div>
  );
}
