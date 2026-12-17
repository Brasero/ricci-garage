import type { Vehicle } from '../../shared/types'
import { ReaderDialog } from '../components/DocumentationButton'
import { Icon } from '../components/Icon'
import type { Entry } from './catalogue'
import type { Campaign } from './recalls'
import { VehicleDetails } from './VehicleContext'

export function ResourceReader({
  entry,
  vehicle,
  close,
  online,
}: {
  entry: Entry | Campaign
  vehicle?: Vehicle
  close: () => void
  online: boolean
}) {
  return (
    <ReaderDialog title={entry.title} close={close}>
      {vehicle && <VehicleDetails vehicle={vehicle} />}
      {'ref' in entry ? (
        <>
          <p className="warning">Seul le constructeur peut confirmer avec le VIN si ce véhicule est concerné.</p>
          {[entry.also, entry].map(
            (a) =>
              a && (
                <section key={a.source}>
                  <h2>
                    {a.source} · {a.date.split('-').reverse().join('/')}
                  </h2>
                  <p>{a.detail}</p>
                  {!a.fields && <p>Actualisez les rappels pour charger les détails.</p>}
                  <dl>
                    {a.fields?.map(([key, value]) => (
                      <div key={key}>
                        <dt>{key}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <a className="link" href={a.url} target="_blank" rel="noreferrer">
                    Source · {a.source} <Icon name="external" size={14} />
                  </a>
                </section>
              ),
          )}
        </>
      ) : (
        <>
          {entry.embedded ? (
            online && (!entry.edition || navigator.pdfViewerEnabled) ? (
              <>
                {entry.edition ? (
                  <object className="reader-notice" type="application/pdf" data={entry.url} aria-label={entry.title}>
                    <p>La lecture de ce PDF en ligne nécessite un lecteur intégré au navigateur.</p>
                  </object>
                ) : (
                  <iframe
                    title={entry.title}
                    src={entry.url}
                    referrerPolicy="no-referrer"
                    sandbox="allow-scripts allow-same-origin allow-forms"
                  />
                )}
                <p>Si la lecture est indisponible, ouvrez la source ou ajoutez le PDF à la fiche du véhicule.</p>
              </>
            ) : (
              <p>
                {online
                  ? 'Ce navigateur ne peut pas afficher le PDF en ligne. Ajoutez le fichier à la fiche du véhicule pour le lire ici.'
                  : 'Ce portail nécessite Internet.'}
              </p>
            )
          ) : (
            <p>
              Ce site ne propose pas de lecture intégrée compatible.{' '}
              {vehicle && 'Si vous disposez du PDF, ajoutez-le aux guides du véhicule pour le consulter ici hors connexion.'}
            </p>
          )}
          <a className="link" href={entry.url} target="_blank" rel="noreferrer">
            Ouvrir le site externe <Icon name="external" size={16} />
          </a>
        </>
      )}
    </ReaderDialog>
  )
}
