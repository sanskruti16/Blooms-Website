from playwright.sync_api import sync_playwright
from pathlib import Path
import os

p=Path(__file__).resolve().parents[2]/'Bloom-Launch-Interactive.html'
with sync_playwright() as pw:
 browser=pw.chromium.launch(headless=True,executable_path=os.environ.get('CHROMIUM_PATH'),args=['--no-sandbox','--disable-dev-shm-usage'])
 errors=[]
 def open_app(width,height):
  page=browser.new_page(viewport={'width':width,'height':height},device_scale_factor=1,accept_downloads=True,has_touch=width<=700)
  page.on('pageerror',lambda err:errors.append(str(err)))
  page.goto(p.as_uri())
  page.locator('.public-hero').wait_for(timeout=15000)
  assert page.locator('.public-tracker-preview').count()==1
  assert page.locator('.public-preview-progress strong').inner_text()=='0 / 6'
  assert page.locator('.public-preview-table .done').count()==0
  assert 'Daily rhythm' not in page.locator('.public-landing').inner_text()
  page.locator('.public-hero [data-action=launch-demo]').click()
  page.locator('#habit-tracker').wait_for()
  assert page.locator('.hero-status strong').inner_text()=='0 / 6'
  assert page.locator('.water-counter strong').inner_text()=='0'
  assert page.locator('#sleep-hours').inner_text()=='—'
  assert page.locator('.mood-option.selected').count()==0
  return page
 def snap(page,name,full=False):
  page.evaluate('window.scrollTo(0,0)')
  page.wait_for_timeout(300)
  page.screenshot(path='/tmp/bloom-launch-'+name+'.png',full_page=full,animations='disabled')
 def no_overflow(page):
  assert page.evaluate('document.documentElement.scrollWidth<=window.innerWidth'),f'Unexpected horizontal overflow at {page.viewport_size}'
 def clean_dashboard(page):
  for selector in ['.daily-plan','.garden-card','.focus-card','.growth-panel']:
   assert page.locator(selector).count()==0, selector
  for text in ['Today’s check-ins','Today’s garden','Focus ritual','MY DAILY RHYTHM','YOUR GROWTH COMPANION']:
   assert text not in page.locator('#content').inner_text()
  assert page.locator('.visual-hero').bounding_box()['y']<page.locator('#habit-tracker').bounding_box()['y']<page.locator('.vision-strip').bounding_box()['y']<page.locator('.essentials-wellness').bounding_box()['y']
 page=open_app(1440,1000)
 clean_dashboard(page)
 assert page.locator('.week-table').count()==1
 assert page.evaluate("document.querySelector('.visual-hero').dataset.phase===phaseAt(new Date())")
 for phase in ['morning','afternoon','evening','night']:
  page.locator('#scene-select').select_option(phase)
  assert page.locator('.visual-hero').get_attribute('data-phase')==phase
  page.wait_for_timeout(300)
  if phase=='night':snap(page,'night')
 page.locator('[data-action=scene-motion]').click()
 assert page.locator('.visual-hero.scene-paused').count()==1
 page.locator('[data-action=scene-motion]').click()
 page.locator('#scene-select').select_option('auto')
 snap(page,'desktop',True)
 page.locator('#habit-tracker [data-action=tracker-day]').click()
 assert page.locator('.day-table').count()==1
 check=page.locator('.day-table [data-action=check]:not([disabled])').first
 start=check.get_attribute('aria-checked');id=check.get_attribute('data-id');date=check.get_attribute('data-date')
 check.click();assert check.get_attribute('aria-checked')!=start
 assert page.locator('.tracker-summary strong').count()==2
 page.locator('[data-action=tracker-week]').click()
 same=page.locator(f'[data-action=check][data-id="{id}"][data-date="{date}"]')
 assert same.get_attribute('aria-checked')!=start
 page.locator('[data-action=tracker-month]').click()
 assert page.locator('.month-table').count()==1
 assert same.get_attribute('aria-checked')!=start
 page.wait_for_timeout(550);page.reload();page.locator('#habit-tracker').wait_for()
 assert page.locator('.month-table').count()==1
 assert same.get_attribute('aria-checked')!=start
 page.locator('[data-action=today-list]').click()
 assert page.locator('.day-table').count()==1
 page.locator('[data-action=tracker-prev]').click()
 assert page.locator('.day-table').count()==1
 assert date not in [x.get_attribute('data-date') for x in page.locator('.day-table [data-action=check]').all()]
 page.locator('[data-action=tracker-today]').click()
 assert same.get_attribute('aria-checked')!=start
 # Verify keyboard interaction and sync.
 same.focus();page.keyboard.press('Space')
 assert same.get_attribute('aria-checked')==start
 page.locator('[data-action=make-postcard]').click()
 page.locator('[name=metrics][value=completion]').set_checked(True)
 with page.expect_download(timeout=10000) as info:page.locator('#modal-submit').click()
 assert info.value.suggested_filename.endswith('.png')
 page.locator('.nav-item[data-page=rituals]').click()
 page.locator('[data-pack=creative]').click()
 page.locator('#modal-body [name=packhabit]').nth(1).set_checked(False)
 page.locator('#modal-submit').click();page.wait_for_timeout(500)
 assert page.locator('#content').get_by_text('Sketch an idea',exact=True).count()>0
 assert page.locator('#content').get_by_text('Explore a new inspiration',exact=True).count()==0
 for name in ['workouts','analytics','vision','journal','profile','admin']:
  page.locator('.nav-item[data-page='+name+']').click()
  assert page.locator('#content .page-header').count(),name
  assert page.locator('.focus-card,.daily-plan,.growth-panel,.garden-card').count()==0
  if name=='journal':assert 'Daily rhythm' not in page.locator('#content').inner_text()
 page.locator('.nav-item[data-page=overview]').click()
 page.locator('[data-action=water-plus]').click()
 assert page.locator('.water-counter strong').inner_text()=='1'
 page.locator('#theme-toggle').click()
 assert page.locator('html').get_attribute('data-theme')=='dark'
 snap(page,'dark')
 no_overflow(page)
 page.close()
 # A fresh mobile context chooses Daily by default and keeps date/habit controls usable.
 mobile=open_app(390,844)
 clean_dashboard(mobile)
 assert mobile.locator('.day-table').count()==1
 assert mobile.locator('.mobile-bottom-nav').is_visible()
 assert mobile.locator('.day-table').evaluate('(e)=>e.scrollWidth<=e.clientWidth+2')
 no_overflow(mobile)
 snap(mobile,'mobile',True)
 mobile.locator('[data-action=tracker-week]').click()
 no_overflow(mobile)
 assert mobile.locator('.week-table').count()==1
 # Today is revealed without the sticky first column covering the date.
 assert mobile.locator('.week-table').evaluate("""(w)=>{let t=w.querySelector('thead .today-col'),first=w.querySelector('thead th');let a=t.getBoundingClientRect(),b=first.getBoundingClientRect(),r=w.getBoundingClientRect();return a.left>=b.right-2&&a.right<=r.right+2}""")
 mobile.locator('[data-action=tracker-month]').click()
 assert mobile.locator('.month-table').count()==1
 assert mobile.locator('.month-table').evaluate("""(w)=>{let t=w.querySelector('thead .today-col'),first=w.querySelector('thead th');let a=t.getBoundingClientRect(),b=first.getBoundingClientRect(),r=w.getBoundingClientRect();return a.left>=b.right-2&&a.right<=r.right+2}""")
 no_overflow(mobile)
 mobile.evaluate("document.getElementById('habit-tracker').scrollIntoView({block:'start'})")
 mobile.wait_for_timeout(300)
 mobile.screenshot(path='/tmp/bloom-launch-mobile-month.png',animations='disabled')
 mobile.locator('.mobile-tab[data-page=vision]').click()
 assert mobile.locator('.mobile-tab[data-page=vision]').get_attribute('aria-current')=='page'
 assert mobile.locator('#content h1').inner_text().lower().find('vision')>=0
 mobile.locator('.mobile-tab[data-page=workouts]').click()
 assert mobile.locator('#content h1').inner_text()=='Workouts'
 mobile.locator('.mobile-tab[data-page=habits]').click()
 mobile.locator('[data-action=tracker-day]').click()
 mobile.set_viewport_size({'width':320,'height':740});mobile.wait_for_timeout(300)
 no_overflow(mobile)
 assert mobile.locator('.day-table').evaluate('(e)=>e.scrollWidth<=e.clientWidth+2')
 mobile.locator('.mobile-tab[data-page=overview]').click()
 no_overflow(mobile)
 for name in ['profile','journal','analytics','rituals','admin']:
  mobile.locator('#menu-toggle').click()
  assert mobile.locator('#menu-toggle').get_attribute('aria-expanded')=='true'
  mobile.locator('.nav-item[data-page='+name+']').click()
  assert mobile.locator('#menu-toggle').get_attribute('aria-expanded')=='false'
  no_overflow(mobile)
 mobile.locator('.mobile-tab[data-page=overview]').click()
 mobile.locator('[data-action=preview-landing]').click()
 assert not mobile.locator('.mobile-bottom-nav').is_visible()
 no_overflow(mobile)
 snap(mobile,'mobile-landing',True)
 assert not errors,errors
 print('PASS task-first ordering, removed sections, all scene phases, daily/weekly/monthly states, checkbox sync and keyboard action, saved view, postcard, routines, prior screens, hydration, dark mode, mobile defaults, mobile navigation, today column visibility and 320px no overflow')
 browser.close()
