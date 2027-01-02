import type { Metadata } from 'next'
import { CityPage } from '@/components/inner/city-page'

export const metadata: Metadata = {
  title: 'Excess Baggage Delivery Service in Vadodara',
  description: 'Bagdrop offers door-to-door excess baggage delivery in Vadodara. Pick up from your home or office — delivered to Vadodara Airport (VDR) or any city in India. Save 40–60% vs airline fees.',
  alternates: {
    canonical: 'https://www.bagdrop.co/vadodara',
  },
  keywords: [
    'excess baggage delivery service vadodara',
    'luggage delivery service vadodara',
    'baggage delivery vadodara airport',
    'door to door luggage delivery vadodara',
    'excess baggage vadodara',
    'luggage transport service vadodara',
    'airport baggage delivery vadodara',
    'baggage pickup vadodara',
    'send luggage vadodara',
    'bagdrop vadodara',
    'vadodara airport luggage delivery',
    'luggage delivery baroda',
    'excess baggage baroda',
  ],
  openGraph: {
    title: 'Excess Baggage Delivery Service in Vadodara — Bagdrop',
    description: 'Door-to-door baggage pickup & delivery in Vadodara. Home to airport, airport to home, or intercity. Delivery in 24–72 hours. Book in 2 minutes.',
    url: 'https://www.bagdrop.co/vadodara',
  },
}

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Service',
      '@id': 'https://www.bagdrop.co/vadodara#service',
      name: 'Excess Baggage Delivery Service in Vadodara',
      description: 'Door-to-door baggage pickup and delivery in Vadodara. We collect from your home or hotel and deliver to Vadodara Airport (VDR) — or from the airport directly to your doorstep.',
      provider: {
        '@type': 'LocalBusiness',
        name: 'Bagdrop',
        url: 'https://www.bagdrop.co',
        telephone: '+916357115711',
        email: 'info@bagdrop.co',
        areaServed: {
          '@type': 'City',
          name: 'Vadodara',
          containedInPlace: { '@type': 'State', name: 'Gujarat' },
        },
      },
      serviceType: 'Baggage Delivery',
      areaServed: { '@type': 'City', name: 'Vadodara' },
    },
    {
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'Does Bagdrop operate in Vadodara?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. Bagdrop provides door-to-door baggage delivery in Vadodara, covering all major areas including Alkapuri, Fatehgunj, Manjalpur, Waghodia Road, Akota, Karelibaug, and more. We cover Vadodara Airport (VDR / Harni Airport) and intercity routes to Mumbai, Ahmedabad, Delhi, and Goa.',
          },
        },
        {
          '@type': 'Question',
          name: 'How much does excess baggage delivery cost in Vadodara?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Bagdrop pricing in Vadodara starts significantly lower than airline excess fees. On most routes, customers save 40–60% compared to airline charges. Get an exact quote on our booking page.',
          },
        },
        {
          '@type': 'Question',
          name: 'What is the pickup area for Vadodara baggage delivery?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'We cover all of Vadodara city and surrounding areas including Alkapuri, Fatehgunj, Manjalpur, Race Course, Old Padra Road, Waghodia Road, Sama, Gotri, Makarpura, Akota, and Karelibaug.',
          },
        },
        {
          '@type': 'Question',
          name: 'Do you deliver from Vadodara Airport to home?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. Our Airport-to-Doorstep service collects your bags directly at Vadodara Airport (VDR) upon arrival and delivers them to your home or hotel — so you can leave the airport hands-free.',
          },
        },
        {
          '@type': 'Question',
          name: 'Which cities can I send luggage to from Vadodara?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'From Vadodara, Bagdrop delivers to Mumbai, Ahmedabad, Delhi, Goa, Surat, Rajkot, and other major cities across India. We also handle intercity routes within Gujarat.',
          },
        },
      ],
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://www.bagdrop.co' },
        { '@type': 'ListItem', position: 2, name: 'Vadodara Baggage Delivery', item: 'https://www.bagdrop.co/vadodara' },
      ],
    },
  ],
}

export default function VadodaraPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <CityPage
        city='Vadodara'
        badge='Now serving Vadodara'
        title={['Excess Baggage Delivery', 'Service in Vadodara']}
        lead='Door-to-door luggage pickup and delivery in Vadodara. We collect from your home, office, or hotel — and deliver to Vadodara Airport (VDR), or directly to any city in India.'
        promise='Save 40–60% vs airline excess fees.'
        image="/images/door-delivery.jpg"
        imagePos="center 20%"
        stats={[
              { stat: '₹50,000', label: 'Marine insurance cover, as an add-on' },
              { stat: '40–60%', label: 'Savings vs airline fees' },
              { stat: '50+', label: 'Cities covered' },
              { stat: '24–72', label: 'Hours, delivery time' },
            ]}
        services={{ heading: 'Our Services in Vadodara', sub: 'Three ways we handle your luggage in Vadodara', items: [
                {
                  title: 'Doorstep → Vadodara Airport',
                  desc: 'Flying out? We pick up your bags from your home or hotel in Vadodara and deliver them to Vadodara Airport (VDR / Harni Airport) before your flight. Travel hands-free.',
                },
                {
                  title: 'Vadodara Airport → Doorstep',
                  desc: 'Just landed in Vadodara? We collect your bags at VDR Airport arrivals and deliver them directly to your home, hotel, or office anywhere in Vadodara city.',
                },
                {
                  title: 'Vadodara → Any City',
                  desc: 'Sending bags to Mumbai, Ahmedabad, Delhi, or Goa? Our intercity service picks up in Vadodara and delivers door-to-door at your destination.',
                },
              ] }}
        areas={{ heading: 'Areas We Cover in Vadodara', sub: 'We pick up and deliver across all major localities in Vadodara', note: '— we cover all of Vadodara district.', items: [
                'Alkapuri', 'Fatehgunj', 'Manjalpur', 'Race Course',
                'Akota', 'Karelibaug', 'Sama', 'Gotri',
                'Waghodia Road', 'Old Padra Road', 'Makarpura', 'Gorwa',
                'Harni', 'Subhanpura', 'Productivity Road', 'Sayajigunj',
              ] }}
        routes={{ heading: 'Popular Routes from Vadodara', sub: 'Send luggage from Vadodara to any major city', items: [
                { from: 'Vadodara', to: 'Mumbai', time: '24–72 hours' },
                { from: 'Vadodara', to: 'Ahmedabad', time: '24–72 hours' },
                { from: 'Vadodara', to: 'Delhi', time: '24–72 hours' },
                { from: 'Vadodara', to: 'Goa', time: '24–72 hours' },
                { from: 'Vadodara', to: 'Surat', time: '24–72 hours' },
                { from: 'Vadodara', to: 'Bangalore', time: '24–72 hours' },
                { from: 'Mumbai', to: 'Vadodara', time: '24–72 hours' },
                { from: 'Delhi', to: 'Vadodara', time: '24–72 hours' },
                { from: 'Ahmedabad', to: 'Vadodara', time: '24–72 hours' },
              ] }}
        how={{ heading: 'How It Works in Vadodara', sub: 'From booking to delivery in 4 steps', steps: [
                { title: 'Book Online', desc: 'Select your route, bag count, and pickup slot. Takes under 2 minutes on our website.' },
                { title: 'We Pick Up', desc: 'Our Vadodara executive arrives at your address on time. We photograph and tag your bags.' },
                { title: 'In Transit', desc: 'You get WhatsApp and email updates as your bags move. Full tracking at every step.' },
                { title: 'Delivered', desc: 'Bags arrive at your destination — before you do, or at the time you choose.' },
              ] }}
        faqs={[
                {
                  q: 'Does Bagdrop operate in Vadodara?',
                  a: 'Yes. Bagdrop operates across all of Vadodara city and surrounding areas. We cover Vadodara Airport (VDR / Harni Airport) and all major localities including Alkapuri, Fatehgunj, Manjalpur, Waghodia Road, Akota, and more.',
                },
                {
                  q: 'How much does excess baggage delivery cost in Vadodara?',
                  a: 'Pricing depends on your route and bag count. On average, customers save 40–60% compared to airline excess fees. Book online to see your exact price.',
                },
                {
                  q: 'How early should I book before my flight?',
                  a: 'We recommend booking at least 24 hours before your flight. Same-day pickup can also be booked online until the last time slot of the day.',
                },
                {
                  q: 'Do you deliver from Vadodara Airport to my home?',
                  a: 'Yes. Our Airport-to-Doorstep service collects your bags at Vadodara Airport (VDR) upon arrival and delivers them to your home or hotel anywhere in Vadodara — so you can leave the airport empty-handed.',
                },
                {
                  q: 'Is my luggage insured during delivery?',
                  a: 'Marine insurance is available as an add-on when you book, with cover up to ₹50,000. We also photograph bags at pickup for documentation.',
                },
                {
                  q: 'Which cities can I send luggage to from Vadodara?',
                  a: 'From Vadodara, we deliver to Mumbai, Ahmedabad, Delhi, Goa, Surat, Rajkot, Bangalore, and other major cities across India.',
                },
              ]}
        faqHeading='Frequently Asked Questions — Vadodara'
        cta={{ title: 'Ready to travel light from Vadodara?', body: 'Book your baggage delivery in Vadodara in under 2 minutes. We handle the bags. You enjoy the journey.' }}
      />
    </>
  )
}
