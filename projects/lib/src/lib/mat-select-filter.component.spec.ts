import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatSelect, MatSelectModule } from '@angular/material/select';
import { MatSelectFilterComponent } from './mat-select-filter.component';

const CARS = ['volvo', 'saab', 'audi'];

@Component({
    imports: [MatSelectModule, MatSelectFilterComponent, ReactiveFormsModule],
    template: `
        @if (visible()) {
            <mat-select
                [multiple]="multiple"
                [formControl]="control"
                [compareWith]="compareWith"
                (valueChange)="valueChanges.push(copy($event))"
            >
                <mat-select-filter
                    [array]="items"
                    [displayMember]="displayMember"
                    [filterDebounceTime]="debounce()"
                    (filteredReturn)="emitted.push($event); filtered.set($event)"
                />
                @if (withEmptyOption) {
                    <mat-option [value]="null">none</mat-option>
                }
                @for (item of filtered(); track item) {
                    <mat-option [value]="item">{{ item?.name ?? item }}</mat-option>
                }
            </mat-select>
        }
    `,
})
class SelectHost {
    multiple = false;
    withEmptyOption = false;
    items: any[] = CARS;
    displayMember?: string;
    compareWith = (a: any, b: any) => a === b;
    readonly control = new FormControl<any>(null);
    readonly visible = signal(true);
    readonly debounce = signal(0);
    readonly filtered = signal<any[]>([]);
    readonly emitted: any[][] = [];
    readonly valueChanges: any[] = [];
    readonly select = viewChild.required(MatSelect);

    copy(value: any): any {
        return Array.isArray(value) ? [...value] : value;
    }
}

@Component({
    imports: [MatSelectModule, MatSelectFilterComponent],
    template: `
        <mat-select multiple [value]="value()" (valueChange)="value.set(copy($event))">
            <mat-select-filter [array]="items" (filteredReturn)="filtered.set($event)" />
            @for (item of filtered(); track item) {
                <mat-option [value]="item">{{ item }}</mat-option>
            }
        </mat-select>
    `,
})
class ValueHost {
    readonly items = CARS;
    readonly filtered = signal(CARS);
    readonly value = signal(['volvo']);
    readonly select = viewChild.required(MatSelect);

    copy(value: string[]): string[] {
        return [...value];
    }
}

@Component({
    imports: [MatSelectFilterComponent],
    template: `
        <mat-select-filter
            [array]="groups"
            [hasGroup]="true"
            groupArrayName="options"
            displayMember="name"
            (filteredReturn)="filtered = $event"
        />
    `,
})
class GroupHost {
    groups: any[] = [
        { label: 'Swedish', options: [{ name: 'Volvo' }, { name: 'Saab' }] },
        { label: 'German', options: [{ name: 'Audi' }] },
        { label: 'Empty', options: null },
    ];
    filtered: any[] = [];
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const input = () => document.querySelector<HTMLInputElement>('.mat-filter-input')!;
const options = () => Array.from(document.querySelectorAll<HTMLElement>('mat-option'));
const optionTexts = () => options().map((option) => option.textContent!.trim());
const triggerText = () => document.querySelector('.mat-mdc-select-trigger')!.textContent!.trim();

describe('MatSelectFilterComponent', () => {
    async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
        await wait(10);
        await fixture.whenStable();
    }

    async function create(setup?: (host: SelectHost) => void): Promise<ComponentFixture<SelectHost>> {
        const fixture = TestBed.createComponent(SelectHost);
        setup?.(fixture.componentInstance);
        fixture.componentInstance.filtered.set(fixture.componentInstance.items);
        await settle(fixture);
        return fixture;
    }

    async function open(fixture: ComponentFixture<SelectHost | ValueHost>): Promise<void> {
        fixture.componentInstance.select().open();
        await settle(fixture);
    }

    async function close(fixture: ComponentFixture<SelectHost | ValueHost>): Promise<void> {
        fixture.componentInstance.select().close();
        await settle(fixture);
    }

    async function type(fixture: ComponentFixture<unknown>, text: string): Promise<void> {
        input().value = text;
        input().dispatchEvent(new Event('input', { bubbles: true }));
        await settle(fixture);
    }

    async function click(fixture: ComponentFixture<unknown>, text: string): Promise<void> {
        options()
            .find((option) => option.textContent!.trim() === text)!
            .click();
        await settle(fixture);
    }

    describe('filtering', () => {
        it('should ignore the letter case', async () => {
            const fixture = await create();
            await open(fixture);
            await type(fixture, 'VOL');
            expect(optionTexts()).toEqual(['volvo']);
        });

        it('should show all options again when the text is cleared', async () => {
            const fixture = await create();
            await open(fixture);
            await type(fixture, 'vol');
            await type(fixture, '');
            expect(optionTexts()).toEqual(CARS);
        });

        it('should show a message when nothing matches', async () => {
            const fixture = await create();
            await open(fixture);
            await type(fixture, 'xyz');
            expect(document.querySelector('.no-results-message')!.textContent!.trim()).toBe('No results');
        });

        it('should accept numbers', async () => {
            const fixture = await create((host) => (host.items = [10, 21, 30]));
            await open(fixture);
            await type(fixture, '1');
            expect(optionTexts()).toEqual(['10', '21']);
        });

        it('should accept objects with a missing or numeric label', async () => {
            const fixture = await create((host) => {
                host.items = [{ name: 'alpha' }, { name: null }, {}, { name: 12 }];
                host.displayMember = 'name';
            });
            await open(fixture);
            await type(fixture, 'al');
            expect(fixture.componentInstance.filtered()).toEqual([{ name: 'alpha' }]);
            await type(fixture, '12');
            expect(fixture.componentInstance.filtered()).toEqual([{ name: 12 }]);
        });

        it('should filter the options of groups', async () => {
            const fixture = TestBed.createComponent(GroupHost);
            await settle(fixture);
            await type(fixture, 'saab');
            expect(fixture.componentInstance.filtered).toEqual([{ label: 'Swedish', options: [{ name: 'Saab' }] }]);
        });
    });

    describe('debounce', () => {
        it('should wait for the current filterDebounceTime', async () => {
            const fixture = await create();
            fixture.componentInstance.debounce.set(300);
            await open(fixture);
            await type(fixture, 'vol');
            expect(optionTexts()).toEqual(CARS);
            await wait(350);
            await settle(fixture);
            expect(optionTexts()).toEqual(['volvo']);
        });
    });

    describe('opening and closing', () => {
        it('should focus the input each time, without moving the mouse', async () => {
            const fixture = await create();
            for (let i = 0; i < 2; i++) {
                await open(fixture);
                expect(document.activeElement).toBe(input());
                await close(fixture);
            }
        });

        it('should clear the filter, so that the selected value stays visible', async () => {
            const fixture = await create((host) => host.control.setValue('volvo'));
            await open(fixture);
            await type(fixture, 'saab');
            await close(fixture);
            expect(triggerText()).toBe('volvo');
            await open(fixture);
            expect(input().value).toBe('');
            expect(optionTexts()).toEqual(CARS);
        });

        it('should open again after a search without results', async () => {
            const fixture = await create();
            await open(fixture);
            await type(fixture, 'xyz');
            await close(fixture);
            await open(fixture);
            expect(optionTexts()).toEqual(CARS);
        });

        it('should open again right after clearing a search without results', async () => {
            const fixture = await create((host) => host.debounce.set(300));
            await open(fixture);
            await type(fixture, 'xyz');
            await wait(350);
            await settle(fixture);
            expect(optionTexts()).toEqual([]);
            await type(fixture, '');
            await close(fixture);
            await open(fixture);
            expect(optionTexts()).toEqual(CARS);
        });

        it('should not apply a text still being debounced', async () => {
            const fixture = await create((host) => host.debounce.set(300));
            await open(fixture);
            await type(fixture, 'xyz');
            await close(fixture);
            await wait(350);
            expect(fixture.componentInstance.emitted).toEqual([CARS]);
        });

        it('should not emit when nothing was typed', async () => {
            const fixture = await create();
            await open(fixture);
            await close(fixture);
            expect(fixture.componentInstance.emitted).toEqual([]);
        });
    });

    describe('destroying', () => {
        it('should not fail and should leave no document listeners', async () => {
            const listen = vi.spyOn(document, 'addEventListener');
            const fixture = await create();
            expect(listen.mock.calls.map(([name]) => name)).not.toContain('mousemove');
            await open(fixture);
            await type(fixture, 'vol');
            fixture.componentInstance.visible.set(false);
            await settle(fixture);
            expect(document.querySelector('.mat-filter')).toBeNull();
            fixture.componentInstance.visible.set(true);
            await settle(fixture);
            await open(fixture);
            expect(optionTexts()).toEqual(CARS);
        });
    });

    describe('keyboard', () => {
        it.each(['a', 'ł', '-', ' ', 'Home', 'End'])('should keep "%s" in the input', async (key) => {
            const fixture = await create();
            await open(fixture);
            const event = new KeyboardEvent('keydown', { key, bubbles: true });
            const stop = vi.spyOn(event, 'stopPropagation');
            input().dispatchEvent(event);
            expect(stop).toHaveBeenCalled();
        });

        it.each(['ArrowDown', 'Enter', 'Escape', 'Tab'])('should pass "%s" to mat-select', async (key) => {
            const fixture = await create();
            await open(fixture);
            const event = new KeyboardEvent('keydown', { key, bubbles: true });
            const stop = vi.spyOn(event, 'stopPropagation');
            input().dispatchEvent(event);
            expect(stop).not.toHaveBeenCalled();
        });
    });

    describe('text of the select while filtering', () => {
        it('should show all selected values', async () => {
            const fixture = await create((host) => {
                host.multiple = true;
                host.control.setValue(['volvo']);
            });
            await open(fixture);
            await type(fixture, 'saab');
            expect(triggerText()).toBe('volvo');
            await click(fixture, 'saab');
            expect(triggerText()).toBe('volvo, saab');
            await type(fixture, 'xyz');
            expect(triggerText()).toBe('volvo, saab');
            await type(fixture, 'volvo');
            await click(fixture, 'volvo');
            expect(triggerText()).toBe('saab');
            await close(fixture);
            expect(triggerText()).toBe('saab');
        });

        it('should show the value of a single select', async () => {
            const fixture = await create((host) => host.control.setValue('volvo'));
            await open(fixture);
            await type(fixture, 'saab');
            expect(triggerText()).toBe('volvo');
            await click(fixture, 'saab');
            expect(triggerText()).toBe('saab');
        });

        it('should show the names of objects', async () => {
            const fixture = await create((host) => {
                host.items = [
                    { id: 1, name: 'alpha' },
                    { id: 2, name: 'beta' },
                ];
                host.displayMember = 'name';
                host.withEmptyOption = true;
                host.compareWith = (a, b) => a.id === b.id;
                host.control.setValue({ id: 1 });
            });
            await open(fixture);
            await type(fixture, 'beta');
            expect(triggerText()).toBe('alpha');
        });

        it('should follow changes made by the application', async () => {
            const fixture = await create((host) => host.control.setValue('volvo'));
            await open(fixture);
            await type(fixture, 'saab');
            fixture.componentInstance.control.setValue('audi');
            await settle(fixture);
            expect(triggerText()).toBe('audi');
            fixture.componentInstance.control.setValue(null);
            await settle(fixture);
            expect(triggerText()).toBe('');
            expect(fixture.componentInstance.select().empty).toBe(true);
        });
    });

    describe('multiple selection', () => {
        async function openMultiple(value: any[], setup?: (host: SelectHost) => void) {
            const fixture = await create((host) => {
                host.multiple = true;
                host.control.setValue(value);
                setup?.(host);
            });
            await open(fixture);
            return fixture;
        }

        it('should keep the selected values hidden by the filter', async () => {
            const fixture = await openMultiple(['volvo']);
            await type(fixture, 'saab');
            await click(fixture, 'saab');
            await type(fixture, 'audi');
            await click(fixture, 'audi');
            expect(fixture.componentInstance.control.value).toEqual(['volvo', 'saab', 'audi']);
            await close(fixture);
            expect(triggerText()).toBe('volvo, saab, audi');
        });

        it('should give the whole value to every listener, once', async () => {
            const fixture = await openMultiple(['volvo']);
            await type(fixture, 'saab');
            await click(fixture, 'saab');
            expect(fixture.componentInstance.valueChanges).toEqual([['volvo', 'saab']]);
        });

        it('should work with a value that is copied by the parent', async () => {
            const fixture = TestBed.createComponent(ValueHost);
            await settle(fixture);
            await open(fixture);
            for (const car of ['saab', 'audi', 'volvo']) {
                await type(fixture, car);
                await click(fixture, car);
            }
            expect(fixture.componentInstance.value()).toEqual(['saab', 'audi']);
        });

        it('should deselect a visible value', async () => {
            const fixture = await openMultiple(['volvo', 'saab']);
            await type(fixture, 'saab');
            await click(fixture, 'saab');
            expect(fixture.componentInstance.control.value).toEqual(['volvo']);
        });

        it('should not bring back values removed by the application', async () => {
            const fixture = await openMultiple(['volvo', 'audi']);
            await type(fixture, 'saab');
            fixture.componentInstance.control.setValue([]);
            await settle(fixture);
            await click(fixture, 'saab');
            expect(fixture.componentInstance.control.value).toEqual(['saab']);
        });

        it('should compare the values with compareWith', async () => {
            const fixture = await openMultiple([{ id: 1 }, { id: 2 }], (host) => {
                host.items = [
                    { id: 1, name: 'alpha' },
                    { id: 2, name: 'beta' },
                ];
                host.displayMember = 'name';
                host.withEmptyOption = true;
                host.compareWith = (a, b) => a.id === b.id;
            });
            await type(fixture, 'alpha');
            await click(fixture, 'alpha');
            expect(fixture.componentInstance.control.value).toEqual([{ id: 2 }]);
        });

        it('should deselect a visible empty option', async () => {
            const fixture = await openMultiple(['volvo'], (host) => (host.withEmptyOption = true));
            await type(fixture, 'saab');
            await click(fixture, 'none');
            expect(fixture.componentInstance.control.value).toEqual(['volvo', null]);
            await click(fixture, 'none');
            expect(fixture.componentInstance.control.value).toEqual(['volvo']);
        });
    });
});
