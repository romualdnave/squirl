import { Component } from '@angular/core';

/** The card offering notifications, until the device tells whether they are on. */
@Component({
  selector: 'sq-push-card-skeleton',
  template: `
    <div class="card block">
      <div class="line heading"><i class="sk" style="width: 210px; height: 16px"></i></div>
      <div class="line"><i class="sk" style="width: 100%; height: 12px"></i></div>
      <div class="line"><i class="sk" style="width: 70%; height: 12px"></i></div>
      <i class="sk button"></i>
      <div class="line later"><i class="sk" style="width: 80px; height: 13px"></i></div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .block {
      padding: 16px;
      margin-top: 16px;
    }
    .line {
      display: flex;
      align-items: center;
      height: 24px;
    }
    .heading {
      height: 20.7px;
      margin-bottom: 6px;
    }
    .button {
      height: 50px;
      margin-top: 16px;
      border-radius: 14px;
    }
    .later {
      justify-content: center;
      height: 40px;
      margin-top: 8px;
    }
  `,
})
export class PushCardSkeleton {}
