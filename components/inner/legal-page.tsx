// Layout of the legal pages. It only arranges the text; the clauses stay in each page's own file.
import { PageHero } from '@/components/inner/page-hero'
import { SideIndex } from '@/components/inner/side-index'

const idOf = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

export function LegalPage({ title, updated, intro, sections, closing }: { title: string; updated: string; intro: string; sections: { title: string; body: React.ReactNode }[]; closing: string }) {
  return (
    <div className="bg-white">
      <PageHero small title={[title]} lead={updated} image="/images/web-slider.jpg" crumb={title} />
      <div className="section-container grid gap-10 py-12 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-20 lg:py-20">
        <SideIndex label={`${title} sections`} items={sections.map(s => ({ id: idOf(s.title), title: s.title }))} />
        <div className="max-w-[70ch]">
          <p className="text-lg font-medium leading-relaxed text-[#172638] sm:text-xl">{intro}</p>
          {sections.map(s => (
            <section key={s.title} id={idOf(s.title)} className="mt-8 scroll-mt-28 border-t border-[#D5DDE6] pt-8">
              <h2 className="font-display text-[22px] font-bold leading-snug tracking-[-0.015em] text-[#172638] sm:text-2xl">{s.title}</h2>
              <div className="mt-3 text-base lg:text-[17px] leading-[1.75] text-[#33455C]">{s.body}</div>
            </section>
          ))}
          <p className="mt-10 border-t border-[#D5DDE6] pt-6 text-[15px] lg:text-base leading-relaxed text-[#40526A]">{closing}</p>
        </div>
      </div>
    </div>
  )
}
