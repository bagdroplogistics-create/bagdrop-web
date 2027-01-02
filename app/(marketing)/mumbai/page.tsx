import type { Metadata } from 'next'
import { CityPage } from '@/components/inner/city-page'

export const metadata: Metadata = {
  title: 'Excess Baggage Delivery Service in Mumbai',
  description: 'Bagdrop offers door-to-door excess baggage delivery in Mumbai. Pick up from your home or office — delivered to Mumbai Airport (BOM/CSIA) or any city in India. Save 40–60% vs airline fees.',
  alternates: {
    canonical: 'https://www.bagdrop.co/mumbai',
  },
  keywords: [
    'excess baggage delivery service mumbai',
    'luggage delivery service mumbai',
    'baggage delivery mumbai airport',
    'door to door luggage delivery mumbai',
    'excess baggage mumbai',
    'luggage transport service mumbai',
    'airport baggage delivery mumbai',
    'baggage pickup mumbai',
    'send luggage mumbai',
    'bagdrop mumbai',
    'mumbai airport luggage delivery',
    'chhatrapati shivaji airport baggage delivery',
    'BOM airport baggage service',
    'excess baggage CSIA mumbai',
  ],
  openGraph: {
    title: 'Excess Baggage Delivery Service in Mumbai — Bagdrop',
    description: 'Door-to-door baggage pickup & delivery in Mumbai. Home to airport, airport to home, or intercity. Fully insured. Book in 2 minutes.',
    url: 'https://www.bagdrop.co/mumbai',
  },
}

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Service',
      '@id': 'https://www.bagdrop.co/mumbai#service',
      name: 'Excess Baggage Delivery Service in Mumbai',
      description: 'Door-to-door baggage pickup and delivery in Mumbai. We collect from your home or hotel and deliver to Mumbai Airport (BOM/CSIA) — or from the airport directly to your doorstep anywhere in Mumbai.',
      provider: {
        '@type': 'LocalBusiness',
        name: 'Bagdrop',
        url: 'https://www.bagdrop.co',
        telephone: '+916357115711',
        email: 'info@bagdrop.co',
        areaServed: {
          '@type': 'City',
          name: 'Mumbai',
          containedInPlace: { '@type': 'State', name: 'Maharashtra' },
        },
      },
      serviceType: 'Baggage Delivery',
      areaServed: { '@type': 'City', name: 'Mumbai' },
    },
    {
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'Does Bagdrop operate in Mumbai?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. Bagdrop provides door-to-door baggage delivery across all of Mumbai, covering areas like Andheri, Bandra, Juhu, Powai, Thane, Navi Mumbai, Borivali, Dadar, Worli, Lower Parel, and more. We serve both Chhatrapati Shivaji Maharaj International Airport (BOM/CSIA) and Juhu Aerodrome for charter connections.',
          },
        },
        {
          '@type': 'Question',
          name: 'How much does excess baggage delivery cost in Mumbai?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Bagdrop pricing in Mumbai is significantly lower than airline excess fees. Customers typically save 40–60%. A bag that costs ₹4,000–8,000 in airline excess typically costs ₹1,500–2,800 with Bagdrop. Get an exact quote on our booking page.',
          },
        },
        {
          '@type': 'Question',
          name: 'Which areas in Mumbai do you cover for baggage pickup?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'We cover all of Mumbai including Andheri, Bandra, Juhu, Powai, Thane, Navi Mumbai, Borivali, Malad, Goregaon, Kandivali, Dadar, Worli, Lower Parel, Colaba, Fort, Churchgate, Chembur, Ghatkopar, and more.',
          },
        },
        {
          '@type': 'Question',
          name: 'Do you deliver from Mumbai Airport to my home?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. Our Airport-to-Doorstep service collects your bags at Chhatrapati Shivaji Maharaj International Airport (BOM) and delivers them directly to your home, hotel, or office anywhere in Mumbai — so you can skip the carousel and leave the airport hands-free.',
          },
        },
        {
          '@type': 'Question',
          name: 'Which cities can I send luggage to from Mumbai?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'From Mumbai, Bagdrop delivers to Delhi, Ahmedabad, Vadodara, Pune, Surat, Goa, Udaipur, Jaipur, Bangalore, and other major cities across India.',
          },
        },
      ],
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.bagdrop.co' },
        { '@type': 'ListItem', position: 2, name: 'Mumbai Baggage Delivery', item: 'https://www.bagdrop.co/mumbai' },
      ],
    },
  ],
}

export default function MumbaiPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <CityPage
        city='Mumbai'
        badge='Now serving Mumbai'
        title={['Excess Baggage Delivery', 'Service in Mumbai']}
        lead='Door-to-door luggage pickup and delivery across Mumbai. We collect from your home, office, or hotel — and deliver to Mumbai Airport (BOM/CSIA), or directly to any city in India.'
        promise='Save 40–60% vs airline excess fees.'
        image="/images/mumbai-airport-night-tarmac.jpg"
        imagePos="center"
        stats={[
              { stat: '₹50,000', label: 'Insurance cover per bag' },
              { stat: '40–60%', label: 'Savings vs airline fees' },
              { stat: '24 hrs', label: 'Advance booking required' },
              { stat: '2–5', label: 'Working days, minimum delivery time' },
            ]}
        services={{ heading: 'Our Services in Mumbai', sub: 'Three ways we handle your luggage in Mumbai', items: [
                {
                  title: 'Doorstep → Mumbai Airport',
                  desc: 'Flying out of BOM? We pick up your bags from your home or hotel anywhere in Mumbai and deliver them to Chhatrapati Shivaji Maharaj International Airport before your flight. Travel hands-free.',
                },
                {
                  title: 'Mumbai Airport → Doorstep',
                  desc: 'Just landed at BOM? We collect your bags at CSIA arrivals and deliver them directly to your home, hotel, or office anywhere in Mumbai — no carousel wait, no cab struggle.',
                },
                {
                  title: 'Mumbai → Any City',
                  desc: 'Sending bags to Delhi, Ahmedabad, Goa, or Udaipur? Our intercity service picks up in Mumbai and delivers door-to-door at your destination across India.',
                },
              ] }}
        areas={{ heading: 'Areas We Cover in Mumbai', sub: 'We pick up and deliver across all major localities in Mumbai', note: '— we cover all of Greater Mumbai and MMR.', items: [
                'Andheri', 'Bandra', 'Juhu', 'Powai',
                'Thane', 'Navi Mumbai', 'Borivali', 'Malad',
                'Goregaon', 'Kandivali', 'Dadar', 'Worli',
                'Lower Parel', 'Colaba', 'Chembur', 'Ghatkopar',
                'Mulund', 'Vikhroli', 'Kurla', 'Santacruz',
              ] }}
        routes={{ heading: 'Popular Routes from Mumbai', sub: 'Send luggage from Mumbai to any major city', items: [
                { from: 'Mumbai', to: 'Delhi', time: '2–5 working days' },
                { from: 'Mumbai', to: 'Ahmedabad', time: '2–5 working days' },
                { from: 'Mumbai', to: 'Goa', time: '2–5 working days' },
                { from: 'Mumbai', to: 'Vadodara', time: '2–5 working days' },
                { from: 'Mumbai', to: 'Udaipur', time: '2–5 working days' },
                { from: 'Mumbai', to: 'Bangalore', time: '2–5 working days' },
                { from: 'Delhi', to: 'Mumbai', time: '2–5 working days' },
                { from: 'Ahmedabad', to: 'Mumbai', time: '2–5 working days' },
                { from: 'Goa', to: 'Mumbai', time: '2–5 working days' },
              ] }}
        how={{ heading: 'How It Works in Mumbai', sub: 'From booking to delivery in 4 steps', steps: [
                { title: 'Book Online', desc: 'Select your route, bag count, and pickup slot. Takes under 2 minutes on our website.' },
                { title: 'We Pick Up', desc: 'Our Mumbai executive arrives at your address on time. We photograph and tag your bags at pickup.' },
                { title: 'In Transit', desc: 'You get WhatsApp and email updates as your bags move. Full tracking at every step.' },
                { title: 'Delivered', desc: 'Bags arrive at your destination — before you do, or at the time you choose.' },
              ] }}
        faqs={[
                {
                  q: 'Does Bagdrop operate in Mumbai?',
                  a: 'Yes. Bagdrop operates across all of Mumbai including South Mumbai, Western Suburbs, Central Suburbs, Thane, and Navi Mumbai. We serve Chhatrapati Shivaji Maharaj International Airport (BOM/CSIA) and cover all major localities.',
                },
                {
                  q: 'How much does excess baggage delivery cost in Mumbai?',
                  a: 'Pricing depends on your route and bag count. On average, customers save 40–60% compared to airline excess fees. Book online to get your exact price instantly.',
                },
                {
                  q: 'How early should I book before my flight from Mumbai?',
                  a: 'We recommend booking at least 24 hours before your flight. For urgent same-day pickup, WhatsApp us and we will try our best to accommodate.',
                },
                {
                  q: 'Do you collect bags from Mumbai Airport arrivals?',
                  a: 'Yes. Our Airport-to-Doorstep service meets you at BOM/CSIA arrivals and delivers your bags to any address in Mumbai — so you skip the carousel and leave the airport empty-handed.',
                },
                {
                  q: 'Is my luggage insured during delivery?',
                  a: 'Yes. Every bag is covered with ₹50,000 standard insurance. We photograph bags at pickup for documentation. High-value upgrades are available on request.',
                },
                {
                  q: 'Which cities can I send luggage to from Mumbai?',
                  a: 'From Mumbai, we deliver to Delhi, Ahmedabad, Vadodara, Goa, Pune, Surat, Udaipur, Jaipur, Bangalore, and other major cities across India.',
                },
              ]}
        faqHeading='Frequently Asked Questions — Mumbai'
        cta={{ title: 'Ready to travel light from Mumbai?', body: 'Book your baggage delivery in Mumbai in under 2 minutes. We handle the bags. You enjoy the journey.' }}
      />
    </>
  )
}
