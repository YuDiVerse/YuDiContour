import { useEffect } from 'react'
import { LIMITS } from '../../core/board/limits'
import { useRoute } from '../../store/route'
import { openDialog } from '../../store/ui'
import Link from '../../ui/Link'
import { Contact, List, Part, TextPage } from './Texts'

/** The first steps, and the questions that people have. The functions are in the reference. */

const Name = ({ children }: { children: string }) => <b className="font-medium">{children}</b>

function Question({ id, question, children }: { id?: string; question: string; children: React.ReactNode }) {
  return (
    <details id={id} className="border-t py-3 scroll-mt-16">
      <summary className="cursor-pointer min-h-8 font-medium">{question}</summary>
      <div className="mt-2 space-y-2 text-text-secondary">{children}</div>
    </details>
  )
}

export default function HelpPage() {
  // Links from other pages lead to one part
  const route = useRoute(state => state.route)
  useEffect(() => {
    const place = location.hash ? document.getElementById(location.hash.slice(1)) : null
    if (place instanceof HTMLDetailsElement) place.open = true
    place?.scrollIntoView()
  }, [route])
  return (
    <TextPage title="Help" intro="Contour is a board without an end. You put frames on it, each with coordinates of its own, and draw maths in them.">
      <Part id="start" title="First steps">
        <ol className="list-decimal pl-5 space-y-2">
          <li>Open <Link to={{ page: 'example', name: 'tangent' }} className="link">an example</Link> or <Link to={{ page: 'lesson', name: 'determinant' }} className="link">a lesson</Link>, and move its slider. Nothing can break, and nothing is saved while you only look and play.</li>
          <li>Make <Link to={{ page: 'board', id: null }} className="link">a board of your own</Link>. Choose <Name>Function</Name> in the row of tools, type <code className="font-mono">sin(x)</code>, and add it. The frame comes by itself.</li>
          <li>Drag the empty board to move around, and turn the wheel or pinch to zoom. Inside a frame the same moves what the frame shows.</li>
          <li>Choose <Name>Vector</Name>, click where it starts and then where it points. Drag its tip to change it. Points, texts and the columns of a matrix move in the same way, and their numbers in the code follow.</li>
          <li>Choose <Name>Slider</Name> to get a number that you can move, and use its name in the formula, as in <code className="font-mono">sin(a*x)</code>.</li>
          <li>Open the panel and its tab <Name>Code</Name>. Every tool has written a line of Python there, and you can change it. <Link to={{ page: 'docs' }} className="link">The reference</Link> has all functions.</li>
        </ol>
        <p>Every key and gesture is in <button className="link" onClick={() => openDialog('shortcuts')}>Keyboard and mouse</button>. On a board the key <kbd>?</kbd> opens it too.</p>
      </Part>

      <Part id="more" title="Where to go on">
        <List>
          <li><Link to={{ page: 'lessons' }} className="link">Lessons</Link> lead from one question to its answer, in algebra, calculus, geometry, statistics and data science.</li>
          <li><Link to={{ page: 'docs' }} className="link">The reference</Link> explains every drawing function, with an example that you can run.</li>
          <li><Link to={{ page: 'gallery' }} className="link">The gallery</Link> has the boards of other people.</li>
          <li><Link to={{ page: 'connect' }} className="link">Claude and other apps</Link> can make boards for you, when you connect them.</li>
        </List>
      </Part>

      <Part id="questions" title="Boards">
        <div>
          <Question question="Where are my boards?">
            <p>In this browser, on this device. With <Link to={{ page: 'account' }} className="link">an account</Link> they are also on our server, so you have them on every device where you sign in.</p>
            <p>Without an account, deleting the data of the browser deletes your boards. Save important ones as a file, or sign in.</p>
          </Question>
          <Question question="I made a mistake. How do I go back?">
            <p><Name>Undo</Name> takes back each step, until you leave the board.</p>
            <p>Older versions need <Link to={{ page: 'account' }} className="link">an account</Link>, because they are on our server. It keeps how a board was before each time that you worked on it, up to ten times. Click the word beside the name of the board that says how it is saved.</p>
          </Question>
          <Question question="How many boards can I have?">
            <p>{LIMITS.guestBoards} without an account and {LIMITS.accountBoards} with one, which is free. When there is no room, Contour asks before it makes a new board: put one into the trash, delete it, or save it as a file. A file can be opened again later. What you have already always opens and saves, also when it is too much.</p>
          </Question>
          <Question question="Why can I not change a lesson or an example?">
            <p>They belong to everybody. You can go through the steps, move the sliders, turn a space, and read and run the code. When you are signed in and have room for one more board, your first change makes a board of your own from it.</p>
          </Question>
          <Question id="share" question="How do I show a board to my class or my readers?">
            <p>Choose <Name>Share</Name> on the board. You get a link that everybody can open without an account, and code that puts the living board into your own page. It is a copy: what you change later stays private until you update it.</p>
            <p>An account can share {LIMITS.sharedBoards} boards at a time. When you make one private, its link stops working and you can share another one.</p>
            <p>The same window saves the board as a picture (PNG or SVG) or as a file.</p>
          </Question>
          <Question question="What does “Server at its limit” mean?">
            <p>Contour runs on a free plan, which ends for the day after many visits. Go on working. Everything is saved in this browser and goes to your account by itself after midnight UTC.</p>
          </Question>
          <Question question="My code was stopped. Why?">
            <p>A run may take {LIMITS.runSeconds} seconds. Use fewer points or steps. Loading a package such as SciPy does not count, but it needs a moment the first time.</p>
          </Question>
        </div>
      </Part>

      <Part id="keys" title="The assistant and your key">
        <div>
          <Question question="Why does the assistant need a key?">
            <p>It uses an AI model of a provider that you choose, such as Claude, OpenAI or Gemini. You pay that provider directly, and Contour earns nothing with it. Everything else works without a key.</p>
            <p>You enter it in <Link to={{ page: 'account' }} className="link">your account</Link>, or on a board in the panel under <Name>Assistant</Name>. You have to be signed in for that.</p>
          </Question>
          <Question question="Who sees my key?">
            <p>Only the provider that it belongs to. It stays in this browser, encrypted, and never goes to our server. It opens only while you are signed in to the account that saved it, so nobody else who uses this browser can take it. <Name>Forget the key</Name> in the settings of the assistant removes it.</p>
            <p>Make a key only for Contour, and give it a limit for spending on the page of your provider. Then a mistake costs little.</p>
          </Question>
          <Question question="Why is my key not on my other device?">
            <p>Because it never leaves the device where you entered it, also with the same account. Enter a key there too. The best is one of its own for each device, so that you can turn them off alone.</p>
          </Question>
          <Question question="What does the provider see?">
            <p>Your question, the open board with its code, and what the code prints. Of your tables it sees the names of the columns and the number of rows. Values only go there when code prints them, and you can read that code.</p>
          </Question>
        </div>
      </Part>

      <Part id="privacy" title="Privacy and safety">
        <div>
          <Question question="Does Contour track me?">
            <p>No. There are no advertisements, no analytics and no cookies. <Link to={{ page: 'privacy' }} className="link">The privacy policy</Link> has everything that is stored.</p>
          </Question>
          <Question question="Is it safe to open the board of somebody else?">
            <p>Its code runs in a closed place in your browser. It reaches neither your boards nor your account, your keys or the network. What a board says can still be wrong. The flag at the top of its page reports it to us.</p>
          </Question>
          <Question question="Can I use data about people?">
            <p>Contour is not made for medical data or other data with special protection. Before you share a board, it asks whether others may get its tables. A picture of the data can say much too.</p>
          </Question>
          <Question question="How do I delete my account?">
            <p>In <Link to={{ page: 'account' }} className="link">your account</Link>, at the end. It deletes your boards, their pictures and everything that you shared from our server at once. Copies for emergencies keep them for up to five weeks. Before that, <Name>Download my data</Name> saves your boards with their data in one file. It does not have their older versions.</p>
          </Question>
          <Question question="Is Contour for children?">
            <p>No. It is made for adults: you have to be 18 or older to use it.</p>
          </Question>
        </div>
      </Part>

      <Part id="contact" title="Something is not working">
        <p>Write to us: <Contact />. Say which browser you use and what you did. A saved board file helps, but look first whether something private is in it.</p>
      </Part>
    </TextPage>
  )
}
