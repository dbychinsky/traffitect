import type { ReactElement } from 'react';
import { RoadIcon, type RoadIconKind } from '#/components/RoadToolbar/RoadIcon';
import styles from './RoadToolbar.module.css';

interface ToolbarSectionHeaderProps {
    readonly icon: RoadIconKind;
    readonly title: string;
}

/** Renders a labelled section heading for the road toolbar. */
export function ToolbarSectionHeader({
    icon,
    title,
}: ToolbarSectionHeaderProps): ReactElement {
    return (
        <h3 className={styles.sectionHeader}>
            <RoadIcon kind={icon} />
            <span>{title}</span>
        </h3>
    );
}
