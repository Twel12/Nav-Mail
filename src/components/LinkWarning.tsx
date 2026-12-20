import { ShieldAlert } from "lucide-react";
import { Button } from "./Button";
import { Modal } from "./Modal";
import "./LinkWarning.css";

interface Props {
  shown: string;
  host: string;
  onOpen: () => void;
  onClose: () => void;
}

export function LinkWarning({ shown, host, onOpen, onClose }: Props) {
  return (
    <Modal label="Check this link" className="link-warning" onClose={onClose}>
      <div className="link-warning__body">
        <ShieldAlert size={20} className="link-warning__icon" />
        <div>
          <h2 className="link-warning__title">This link goes somewhere else</h2>
          <p className="link-warning__text">
            It shows <strong>{shown}</strong> but opens <strong>{host}</strong>.
          </p>
        </div>
      </div>
      <div className="link-warning__actions">
        <Button autoFocus onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={onOpen}>Open anyway</Button>
      </div>
    </Modal>
  );
}
